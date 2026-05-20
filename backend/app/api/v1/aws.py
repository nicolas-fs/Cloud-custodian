"""
CloudCustodian - Endpoints AWS
POST /api/v1/aws/connect    - Conectar cuenta AWS (cifra credenciales en Redis)
GET  /api/v1/aws/scan       - Escanear recursos y calcular ahorro
POST /api/v1/aws/apply      - Aplicar acciones de ahorro
DELETE /api/v1/aws/disconnect - Desconectar cuenta (eliminar de Redis)
"""

from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.models import User, AWSAccount, ScanResult, AuditLog
from app.schemas.schemas import (
    AWSCredentialsInput, AWSConnectionResponse,
    DashboardData, ApplySavingsRequest, ApplySavingsResponse, ActionResult
)
from app.services.auth_service import get_current_user
from app.services.aws_service import (
    validate_aws_credentials, run_full_scan, apply_savings_actions
)
from app.services.credentials_service import (
    store_credentials, retrieve_credentials, delete_credentials, get_credentials_ttl
)

router = APIRouter(prefix="/aws", tags=["AWS"])


@router.post(
    "/connect",
    response_model=AWSConnectionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Conectar cuenta AWS",
    description=(
        "Valida las credenciales AWS usando STS, las cifra con AES-256 "
        "y las almacena en Redis por 24 horas. Las credenciales NUNCA se "
        "guardan en base de datos."
    ),
)
async def connect_aws_account(
    payload: AWSCredentialsInput,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # 1. Validar credenciales contra AWS STS
    credentials_dict = {
        "access_key_id": payload.access_key_id,
        "secret_access_key": payload.secret_access_key,
        "region": payload.region,
    }

    try:
        identity = await validate_aws_credentials(credentials_dict)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )

    aws_account_id = identity["account_id"]

    # 2. Cifrar y almacenar en Redis (24h TTL)
    session_key = await store_credentials(credentials_dict)

    # 3. Guardar/actualizar metadata en PostgreSQL (sin credenciales)
    result = await db.execute(
        select(AWSAccount).where(
            AWSAccount.user_id == current_user.id,
            AWSAccount.aws_account_id == aws_account_id,
        )
    )
    aws_account = result.scalar_one_or_none()

    if aws_account:
        # Actualizar la clave de sesión Redis
        aws_account.redis_session_key = session_key
        aws_account.is_active = True
    else:
        aws_account = AWSAccount(
            user_id=current_user.id,
            aws_account_id=aws_account_id,
            redis_session_key=session_key,
        )
        db.add(aws_account)

    await db.flush()

    return AWSConnectionResponse(
        aws_account_id=aws_account_id,
        alias=aws_account.alias,
        region=payload.region,
        session_key=session_key,
        expires_in_seconds=86400,  # 24 horas
        connected_at=datetime.now(timezone.utc),
    )


@router.get(
    "/scan",
    response_model=DashboardData,
    summary="Escanear recursos AWS",
    description=(
        "Recupera las credenciales cifradas de Redis, ejecuta el escaneo de "
        "EC2 idle, snapshots huérfanos e IPs no asignadas, y retorna el dashboard."
    ),
)
async def scan_aws_resources(
    session_key: str = Query(..., description="Clave de sesión retornada por /connect"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # 1. Recuperar y descifrar credenciales de Redis
    credentials = await retrieve_credentials(session_key)
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesión AWS expirada o inválida. Vuelve a conectar tu cuenta.",
        )

    # 2. Ejecutar escaneo completo
    try:
        dashboard_data = await run_full_scan(credentials)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Error al escanear recursos AWS: {str(e)}",
        )

    # 3. Guardar resultado del escaneo en PostgreSQL
    result = await db.execute(
        select(AWSAccount).where(
            AWSAccount.user_id == current_user.id,
            AWSAccount.aws_account_id == dashboard_data.aws_account_id,
        )
    )
    aws_account = result.scalar_one_or_none()

    if aws_account:
        scan_result = ScanResult(
            aws_account_id=aws_account.id,
            idle_instances=[i.model_dump(mode="json") for i in dashboard_data.idle_instances],
            orphan_snapshots=[s.model_dump(mode="json") for s in dashboard_data.orphan_snapshots],
            unassigned_eips=[e.model_dump(mode="json") for e in dashboard_data.unassigned_eips],
            estimated_monthly_savings=dashboard_data.total_estimated_monthly_savings,
            region=dashboard_data.region,
        )
        db.add(scan_result)
        aws_account.last_scanned_at = datetime.now(timezone.utc)

    return dashboard_data


@router.post(
    "/apply",
    response_model=ApplySavingsResponse,
    summary="Aplicar acciones de ahorro",
    description=(
        "Ejecuta las acciones seleccionadas: detiene instancias EC2 idle, "
        "elimina snapshots huérfanos y libera IPs elásticas no asignadas."
    ),
)
async def apply_savings(
    payload: ApplySavingsRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # 1. Recuperar credenciales de Redis
    credentials = await retrieve_credentials(payload.session_key)
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesión AWS expirada. Vuelve a conectar tu cuenta.",
        )

    # 2. Validar que hay algo que hacer
    total_actions = (
        len(payload.stop_instances) +
        len(payload.delete_snapshots) +
        len(payload.release_eips)
    )
    if total_actions == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No se seleccionaron recursos para optimizar.",
        )

    # 3. Ejecutar acciones en AWS
    region = credentials.get("region", "us-east-1")
    try:
        raw_results = await apply_savings_actions(
            credentials=credentials,
            stop_instances=payload.stop_instances,
            delete_snapshots=payload.delete_snapshots,
            release_eips=payload.release_eips,
            region=region,
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Error ejecutando acciones AWS: {str(e)}",
        )

    # 4. Construir respuesta y registrar en auditoría
    results = [ActionResult(**r) for r in raw_results]
    successful = [r for r in results if r.status == "SUCCESS"]
    failed = [r for r in results if r.status == "FAILED"]
    total_savings = sum(r.estimated_saving for r in successful)

    # Registrar en audit_log (obtener la cuenta AWS)
    aws_identity = await validate_aws_credentials(credentials)
    aws_account_result = await db.execute(
        select(AWSAccount).where(
            AWSAccount.user_id == current_user.id,
            AWSAccount.aws_account_id == aws_identity["account_id"],
        )
    )
    aws_account = aws_account_result.scalar_one_or_none()

    if aws_account:
        for r in results:
            audit_entry = AuditLog(
                user_id=current_user.id,
                aws_account_id=aws_account.id,
                action_type=r.action_type,
                resource_id=r.resource_id,
                status=r.status,
                error_message=r.error_message,
                estimated_saving=r.estimated_saving,
            )
            db.add(audit_entry)

    return ApplySavingsResponse(
        total_actions=total_actions,
        successful_actions=len(successful),
        failed_actions=len(failed),
        results=results,
        total_applied_monthly_savings=total_savings,
    )


@router.delete(
    "/disconnect",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Desconectar cuenta AWS",
    description="Elimina las credenciales cifradas de Redis inmediatamente.",
)
async def disconnect_aws(
    session_key: str = Query(...),
    current_user: User = Depends(get_current_user),
):
    deleted = await delete_credentials(session_key)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sesión no encontrada o ya expirada.",
        )
