"""
CloudCustodian - Schemas Pydantic
Validación de request/response para la API REST
"""

from datetime import datetime
from decimal import Decimal
from typing import Optional, List, Literal
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field, field_validator
import re


# ============================================================
# Auth / Users
# ============================================================

class UserCreate(BaseModel):
    """Schema para crear un nuevo usuario."""
    email: EmailStr
    password: str = Field(min_length=8, max_length=100)
    full_name: Optional[str] = Field(None, max_length=255)

    @field_validator("password")
    @classmethod
    def password_strength(cls, v: str) -> str:
        """Valida que la contraseña tenga mínima complejidad."""
        if not re.search(r"[A-Z]", v):
            raise ValueError("La contraseña debe tener al menos una mayúscula")
        if not re.search(r"[0-9]", v):
            raise ValueError("La contraseña debe tener al menos un número")
        return v


class UserLogin(BaseModel):
    """Schema para login."""
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    """Schema de respuesta con datos del usuario (sin contraseña)."""
    id: UUID
    email: str
    full_name: Optional[str]
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    """Respuesta de autenticación exitosa."""
    access_token: str
    token_type: str = "bearer"
    expires_in: int  # segundos
    user: UserResponse


# ============================================================
# AWS Credentials (NUNCA se almacenan en DB)
# ============================================================

class AWSCredentialsInput(BaseModel):
    """
    Credenciales AWS que provee el usuario.
    Se validan y luego se cifran - NUNCA se loguean.
    """
    access_key_id: str = Field(
        min_length=16,
        max_length=32,
        description="AWS Access Key ID (comienza con AKIA o ASIA)"
    )
    secret_access_key: str = Field(
        min_length=20,
        max_length=100,
        description="AWS Secret Access Key"
    )
    region: str = Field(
        default="us-east-1",
        description="Región AWS por defecto"
    )

    @field_validator("access_key_id")
    @classmethod
    def validate_access_key(cls, v: str) -> str:
        # Access keys comienzan con AKIA (long-term) o ASIA (temporary)
        if not re.match(r"^(AKIA|ASIA)[A-Z0-9]{12,}$", v):
            raise ValueError("Access Key ID inválida. Debe comenzar con AKIA o ASIA")
        return v

    model_config = {
        # Excluir campos de representación por seguridad
        "json_schema_extra": {
            "examples": [
                {
                    "access_key_id": "AKIAIOSFODNN7EXAMPLE",
                    "secret_access_key": "***REDACTED***",
                    "region": "us-east-1"
                }
            ]
        }
    }


class AWSConnectionResponse(BaseModel):
    """Respuesta tras conectar una cuenta AWS exitosamente."""
    aws_account_id: str  # 12 dígitos del account ID de AWS
    alias: Optional[str]
    region: str
    # Clave de sesión en Redis (para el frontend hacer polling)
    session_key: str
    expires_in_seconds: int
    connected_at: datetime


# ============================================================
# Recursos AWS - EC2 / Snapshots / EIPs
# ============================================================

class IdleInstance(BaseModel):
    """Instancia EC2 con bajo uso de CPU."""
    instance_id: str
    instance_type: str
    state: str
    region: str
    avg_cpu_percent: float
    # Costo estimado de apagar esta instancia en USD/mes
    estimated_monthly_saving: Decimal
    tags: dict = Field(default_factory=dict)
    launch_time: Optional[datetime] = None


class OrphanSnapshot(BaseModel):
    """Snapshot de EBS sin volumen de origen asociado."""
    snapshot_id: str
    volume_id: Optional[str]  # None si el volumen fue eliminado
    size_gb: int
    region: str
    # Costo estimado de eliminar este snapshot en USD/mes
    estimated_monthly_saving: Decimal
    created_at: Optional[datetime] = None
    description: Optional[str] = None
    tags: dict = Field(default_factory=dict)


class UnassignedEIP(BaseModel):
    """IP elástica no asociada a ninguna instancia o NAT Gateway."""
    allocation_id: str
    public_ip: str
    region: str
    # AWS cobra $0.005/hora por EIP no asignada
    estimated_monthly_saving: Decimal = Decimal("3.60")


class DashboardData(BaseModel):
    """Datos completos del dashboard de optimización."""
    aws_account_id: str
    region: str
    scanned_at: datetime
    idle_instances: List[IdleInstance] = Field(default_factory=list)
    orphan_snapshots: List[OrphanSnapshot] = Field(default_factory=list)
    unassigned_eips: List[UnassignedEIP] = Field(default_factory=list)
    total_estimated_monthly_savings: Decimal
    # Desglose por categoría
    savings_breakdown: dict = Field(default_factory=dict)


# ============================================================
# Acciones de optimización
# ============================================================

class ApplySavingsRequest(BaseModel):
    """
    Request para ejecutar las acciones de ahorro.
    El usuario selecciona qué recursos quiere optimizar.
    """
    session_key: str  # Clave Redis para recuperar credenciales
    stop_instances: List[str] = Field(
        default_factory=list,
        description="Lista de instance_id a detener"
    )
    delete_snapshots: List[str] = Field(
        default_factory=list,
        description="Lista de snapshot_id a eliminar"
    )
    release_eips: List[str] = Field(
        default_factory=list,
        description="Lista de allocation_id a liberar"
    )


class ActionResult(BaseModel):
    """Resultado de una acción individual sobre un recurso."""
    resource_id: str
    action_type: Literal["STOP_INSTANCE", "DELETE_SNAPSHOT", "RELEASE_EIP"]
    status: Literal["SUCCESS", "FAILED"]
    error_message: Optional[str] = None
    estimated_saving: Decimal


class ApplySavingsResponse(BaseModel):
    """Respuesta completa tras aplicar las acciones de ahorro."""
    total_actions: int
    successful_actions: int
    failed_actions: int
    results: List[ActionResult]
    total_applied_monthly_savings: Decimal
