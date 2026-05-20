"""
CloudCustodian - Servicio AWS
Escaneo de recursos cloud usando boto3.
Detecta: EC2 idle, snapshots huérfanos, IPs elásticas no asignadas.

POLÍTICA DE SEGURIDAD:
- Las credenciales se pasan directamente a boto3 y NUNCA se loguean
- Los clientes boto3 se crean por solicitud y no se cachean
- En ningún punto se serializa un objeto con credenciales
"""

import logging
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional

import boto3
from botocore.exceptions import ClientError, NoCredentialsError
from mypy_boto3_cloudwatch import CloudWatchClient  # solo para typing

from app.schemas.schemas import (
    DashboardData, IdleInstance, OrphanSnapshot, UnassignedEIP
)

logger = logging.getLogger(__name__)

# ============================================================
# Precios aproximados AWS (USD/hora) para cálculo de ahorro
# Solo para estimaciones, no son precios exactos de producción
# ============================================================
EC2_HOURLY_PRICES = {
    "t2.micro":    0.0116,
    "t2.small":    0.023,
    "t2.medium":   0.0464,
    "t2.large":    0.0928,
    "t3.micro":    0.0104,
    "t3.small":    0.0208,
    "t3.medium":   0.0416,
    "t3.large":    0.0832,
    "t3.xlarge":   0.1664,
    "t3.2xlarge":  0.3328,
    "m5.large":    0.096,
    "m5.xlarge":   0.192,
    "m5.2xlarge":  0.384,
    "m5.4xlarge":  0.768,
    "c5.large":    0.085,
    "c5.xlarge":   0.170,
    "r5.large":    0.126,
    "r5.xlarge":   0.252,
}
DEFAULT_EC2_HOURLY = 0.05  # Precio genérico si el tipo no está en la tabla
EBS_SNAPSHOT_GB_MONTH = 0.05   # $0.05/GB-mes
EIP_HOURLY = 0.005              # $0.005/hora por EIP no asociada
HOURS_PER_MONTH = 730


def _create_boto3_client(service: str, credentials: dict):
    """
    Crea un cliente boto3 con las credenciales proporcionadas.
    Las credenciales provienen del objeto descifrado de Redis.

    IMPORTANTE: No loguear el objeto credentials bajo ninguna circunstancia.
    """
    return boto3.client(
        service,
        aws_access_key_id=credentials["access_key_id"],
        aws_secret_access_key=credentials["secret_access_key"],
        region_name=credentials.get("region", "us-east-1"),
    )


async def validate_aws_credentials(credentials: dict) -> dict:
    """
    Valida las credenciales AWS usando STS GetCallerIdentity.
    Retorna el AccountID y ARN del caller.

    Args:
        credentials: dict con access_key_id, secret_access_key, region

    Raises:
        ValueError: Si las credenciales son inválidas
    """
    try:
        sts = _create_boto3_client("sts", credentials)
        identity = sts.get_caller_identity()
        return {
            "account_id": identity["Account"],
            "arn": identity["Arn"],
            "user_id": identity["UserId"],
        }
    except (ClientError, NoCredentialsError) as e:
        error_code = getattr(e, "response", {}).get("Error", {}).get("Code", "Unknown")
        if error_code in ("InvalidClientTokenId", "SignatureDoesNotMatch", "AuthFailure"):
            raise ValueError("Las credenciales AWS son inválidas o están expiradas")
        raise ValueError(f"Error validando credenciales: {error_code}")


async def scan_idle_ec2(credentials: dict, region: str) -> list[IdleInstance]:
    """
    Detecta instancias EC2 con CPU promedio < 5% en los últimos 7 días.
    Usa CloudWatch GetMetricStatistics.
    """
    ec2 = _create_boto3_client("ec2", credentials)
    cw = _create_boto3_client("cloudwatch", credentials)

    idle_instances = []
    end_time = datetime.now(timezone.utc)
    start_time = end_time - timedelta(days=7)

    try:
        # Listar instancias en estado 'running'
        paginator = ec2.get_paginator("describe_instances")
        pages = paginator.paginate(
            Filters=[{"Name": "instance-state-name", "Values": ["running"]}]
        )

        for page in pages:
            for reservation in page["Reservations"]:
                for instance in reservation["Instances"]:
                    instance_id = instance["InstanceId"]
                    instance_type = instance["InstanceType"]

                    # Consultar CPU promedio en CloudWatch
                    try:
                        response = cw.get_metric_statistics(
                            Namespace="AWS/EC2",
                            MetricName="CPUUtilization",
                            Dimensions=[{"Name": "InstanceId", "Value": instance_id}],
                            StartTime=start_time,
                            EndTime=end_time,
                            Period=86400,  # 1 día en segundos
                            Statistics=["Average"],
                        )

                        datapoints = response.get("Datapoints", [])
                        if not datapoints:
                            # Sin métricas (instancia muy nueva o CloudWatch no configurado)
                            continue

                        avg_cpu = sum(dp["Average"] for dp in datapoints) / len(datapoints)

                        # Umbral: menos del 5% de CPU promedio = idle
                        if avg_cpu < 5.0:
                            hourly_price = EC2_HOURLY_PRICES.get(
                                instance_type, DEFAULT_EC2_HOURLY
                            )
                            monthly_saving = Decimal(
                                str(round(hourly_price * HOURS_PER_MONTH, 2))
                            )

                            # Extraer tags como diccionario
                            tags = {
                                t["Key"]: t["Value"]
                                for t in instance.get("Tags", [])
                            }

                            idle_instances.append(IdleInstance(
                                instance_id=instance_id,
                                instance_type=instance_type,
                                state=instance["State"]["Name"],
                                region=region,
                                avg_cpu_percent=round(avg_cpu, 2),
                                estimated_monthly_saving=monthly_saving,
                                tags=tags,
                                launch_time=instance.get("LaunchTime"),
                            ))
                    except ClientError:
                        # Continuar con otras instancias si una falla
                        logger.warning(f"No se pudo obtener métricas de {instance_id}")
                        continue

    except ClientError as e:
        logger.error(f"Error listando instancias EC2: {e.response['Error']['Code']}")

    return idle_instances


async def scan_orphan_snapshots(credentials: dict, region: str) -> list[OrphanSnapshot]:
    """
    Detecta snapshots de EBS cuyo volumen de origen ya no existe.
    Snapshots 'owned-by: self' donde el volume no está en la cuenta.
    """
    ec2 = _create_boto3_client("ec2", credentials)
    orphan_snapshots = []

    try:
        # Obtener todos los volúmenes existentes en la región
        vol_response = ec2.describe_volumes()
        existing_volumes = {
            v["VolumeId"] for v in vol_response.get("Volumes", [])
        }

        # Listar snapshots propios
        paginator = ec2.get_paginator("describe_snapshots")
        pages = paginator.paginate(OwnerIds=["self"])

        for page in pages:
            for snapshot in page["Snapshots"]:
                volume_id = snapshot.get("VolumeId")

                # Es huérfano si el volume_id ya no existe en la cuenta
                if volume_id and volume_id not in existing_volumes:
                    size_gb = snapshot.get("VolumeSize", 0)
                    monthly_saving = Decimal(
                        str(round(size_gb * EBS_SNAPSHOT_GB_MONTH, 2))
                    )
                    tags = {
                        t["Key"]: t["Value"]
                        for t in snapshot.get("Tags", [])
                    }

                    orphan_snapshots.append(OrphanSnapshot(
                        snapshot_id=snapshot["SnapshotId"],
                        volume_id=volume_id,
                        size_gb=size_gb,
                        region=region,
                        estimated_monthly_saving=monthly_saving,
                        created_at=snapshot.get("StartTime"),
                        description=snapshot.get("Description"),
                        tags=tags,
                    ))

    except ClientError as e:
        logger.error(f"Error escaneando snapshots: {e.response['Error']['Code']}")

    return orphan_snapshots


async def scan_unassigned_eips(credentials: dict, region: str) -> list[UnassignedEIP]:
    """
    Detecta IPs elásticas (EIP) que no están asociadas a ninguna instancia.
    AWS cobra $0.005/hora por EIP no utilizada = ~$3.60/mes.
    """
    ec2 = _create_boto3_client("ec2", credentials)
    unassigned_eips = []

    try:
        response = ec2.describe_addresses()
        for address in response.get("Addresses", []):
            # Sin AssociationId = IP no asignada
            if "AssociationId" not in address:
                unassigned_eips.append(UnassignedEIP(
                    allocation_id=address["AllocationId"],
                    public_ip=address["PublicIp"],
                    region=region,
                    estimated_monthly_saving=Decimal(
                        str(round(EIP_HOURLY * HOURS_PER_MONTH, 2))
                    ),
                ))
    except ClientError as e:
        logger.error(f"Error listando EIPs: {e.response['Error']['Code']}")

    return unassigned_eips


async def run_full_scan(credentials: dict) -> DashboardData:
    """
    Ejecuta el escaneo completo de recursos y calcula el ahorro estimado.

    Args:
        credentials: dict descifrado de Redis (access_key_id, secret_access_key, region)

    Returns:
        DashboardData con todos los hallazgos y estimados de ahorro
    """
    region = credentials.get("region", "us-east-1")

    # Ejecutar los tres escaneos en paralelo (boto3 es sync, usar con ThreadPool en prod)
    idle_instances = await scan_idle_ec2(credentials, region)
    orphan_snapshots = await scan_orphan_snapshots(credentials, region)
    unassigned_eips = await scan_unassigned_eips(credentials, region)

    # Calcular ahorro total
    savings_instances = sum(i.estimated_monthly_saving for i in idle_instances)
    savings_snapshots = sum(s.estimated_monthly_saving for s in orphan_snapshots)
    savings_eips = sum(e.estimated_monthly_saving for e in unassigned_eips)
    total_savings = savings_instances + savings_snapshots + savings_eips

    # Obtener account ID para la respuesta
    try:
        identity = await validate_aws_credentials(credentials)
        aws_account_id = identity["account_id"]
    except Exception:
        aws_account_id = "UNKNOWN"

    return DashboardData(
        aws_account_id=aws_account_id,
        region=region,
        scanned_at=datetime.now(timezone.utc),
        idle_instances=idle_instances,
        orphan_snapshots=orphan_snapshots,
        unassigned_eips=unassigned_eips,
        total_estimated_monthly_savings=total_savings,
        savings_breakdown={
            "ec2_instances": float(savings_instances),
            "ebs_snapshots": float(savings_snapshots),
            "elastic_ips": float(savings_eips),
        },
    )


async def apply_savings_actions(
    credentials: dict,
    stop_instances: list[str],
    delete_snapshots: list[str],
    release_eips: list[str],
    region: str,
) -> list[dict]:
    """
    Ejecuta las acciones de optimización seleccionadas por el usuario.
    Retorna lista de resultados por cada acción.
    """
    ec2 = _create_boto3_client("ec2", credentials)
    results = []

    # --- Detener instancias EC2 idle ---
    for instance_id in stop_instances:
        try:
            ec2.stop_instances(InstanceIds=[instance_id])
            hourly = DEFAULT_EC2_HOURLY
            results.append({
                "resource_id": instance_id,
                "action_type": "STOP_INSTANCE",
                "status": "SUCCESS",
                "estimated_saving": round(hourly * HOURS_PER_MONTH, 2),
            })
            logger.info(f"Instancia {instance_id} detenida correctamente")
        except ClientError as e:
            error_code = e.response["Error"]["Code"]
            results.append({
                "resource_id": instance_id,
                "action_type": "STOP_INSTANCE",
                "status": "FAILED",
                "error_message": f"Error AWS: {error_code}",
                "estimated_saving": 0,
            })

    # --- Eliminar snapshots huérfanos ---
    for snapshot_id in delete_snapshots:
        try:
            ec2.delete_snapshot(SnapshotId=snapshot_id)
            results.append({
                "resource_id": snapshot_id,
                "action_type": "DELETE_SNAPSHOT",
                "status": "SUCCESS",
                "estimated_saving": 0,  # Variable según tamaño
            })
        except ClientError as e:
            error_code = e.response["Error"]["Code"]
            results.append({
                "resource_id": snapshot_id,
                "action_type": "DELETE_SNAPSHOT",
                "status": "FAILED",
                "error_message": f"Error AWS: {error_code}",
                "estimated_saving": 0,
            })

    # --- Liberar IPs elásticas ---
    for allocation_id in release_eips:
        try:
            ec2.release_address(AllocationId=allocation_id)
            results.append({
                "resource_id": allocation_id,
                "action_type": "RELEASE_EIP",
                "status": "SUCCESS",
                "estimated_saving": round(EIP_HOURLY * HOURS_PER_MONTH, 2),
            })
        except ClientError as e:
            error_code = e.response["Error"]["Code"]
            results.append({
                "resource_id": allocation_id,
                "action_type": "RELEASE_EIP",
                "status": "FAILED",
                "error_message": f"Error AWS: {error_code}",
                "estimated_saving": 0,
            })

    return results
