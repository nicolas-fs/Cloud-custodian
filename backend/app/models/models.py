"""
CloudCustodian - Modelos de base de datos (SQLAlchemy)
Mapeo ORM de las tablas definidas en schema.sql
"""

import uuid
from datetime import datetime
from decimal import Decimal
from sqlalchemy import (
    String, Boolean, DateTime, ForeignKey,
    Text, Numeric, func
)
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class User(Base):
    """Modelo de usuario de la plataforma."""
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str | None] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_superuser: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Relaciones
    aws_accounts: Mapped[list["AWSAccount"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    audit_logs: Mapped[list["AuditLog"]] = relationship(back_populates="user")

    def __repr__(self) -> str:
        return f"<User email={self.email}>"


class AWSAccount(Base):
    """
    Metadata de cuentas AWS conectadas.
    Las credenciales NO se almacenan aquí, solo en Redis cifradas.
    """
    __tablename__ = "aws_accounts"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    aws_account_id: Mapped[str] = mapped_column(String(12), nullable=False)
    alias: Mapped[str | None] = mapped_column(String(255))
    # Clave en Redis: "creds:{aws_account_id}:{session_token}"
    redis_session_key: Mapped[str | None] = mapped_column(String(255))
    last_scanned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Relaciones
    user: Mapped["User"] = relationship(back_populates="aws_accounts")
    scan_results: Mapped[list["ScanResult"]] = relationship(
        back_populates="aws_account", cascade="all, delete-orphan"
    )
    audit_logs: Mapped[list["AuditLog"]] = relationship(back_populates="aws_account")

    def __repr__(self) -> str:
        return f"<AWSAccount id={self.aws_account_id}>"


class ScanResult(Base):
    """Resultado de un escaneo de recursos AWS en un momento dado."""
    __tablename__ = "scan_results"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    aws_account_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("aws_accounts.id", ondelete="CASCADE"), nullable=False
    )
    scanned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # JSON: lista de instancias EC2 con CPU < 5% por 7 días
    idle_instances: Mapped[list] = mapped_column(JSONB, default=list)
    # JSON: snapshots sin volumen de origen
    orphan_snapshots: Mapped[list] = mapped_column(JSONB, default=list)
    # JSON: IPs elásticas no asociadas a ninguna instancia
    unassigned_eips: Mapped[list] = mapped_column(JSONB, default=list)
    estimated_monthly_savings: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), default=0.00
    )
    region: Mapped[str] = mapped_column(String(50), default="us-east-1")

    # Relaciones
    aws_account: Mapped["AWSAccount"] = relationship(back_populates="scan_results")


class AuditLog(Base):
    """Registro de auditoría de cada acción de optimización ejecutada."""
    __tablename__ = "audit_log"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    aws_account_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("aws_accounts.id", ondelete="CASCADE"), nullable=False
    )
    action_type: Mapped[str] = mapped_column(String(50), nullable=False)
    resource_id: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="PENDING")
    error_message: Mapped[str | None] = mapped_column(Text)
    estimated_saving: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    executed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    # Relaciones
    user: Mapped["User"] = relationship(back_populates="audit_logs")
    aws_account: Mapped["AWSAccount"] = relationship(back_populates="audit_logs")
