-- ============================================================
-- CloudCustodian - Esquema de base de datos PostgreSQL
-- Autor: CloudCustodian Team
-- Descripción: Tablas para gestión de usuarios y auditoría de acciones
-- ============================================================

-- Extensión para UUIDs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- Tabla de usuarios
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) NOT NULL UNIQUE,
    -- Contraseña hasheada con bcrypt (nunca en texto plano)
    hashed_password VARCHAR(255) NOT NULL,
    full_name VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_superuser BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- ============================================================
-- Tabla de cuentas AWS conectadas (solo metadata, sin credenciales)
-- Las credenciales AWS se almacenan cifradas en Redis por 24h
-- ============================================================
CREATE TABLE IF NOT EXISTS aws_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- Account ID de AWS (12 dígitos), obtenido via STS GetCallerIdentity
    aws_account_id VARCHAR(12) NOT NULL,
    alias VARCHAR(255),
    -- Clave de Redis donde viven las credenciales cifradas (TTL 24h)
    redis_session_key VARCHAR(255),
    last_scanned_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, aws_account_id)
);

CREATE INDEX IF NOT EXISTS idx_aws_accounts_user_id ON aws_accounts(user_id);

-- ============================================================
-- Tabla de resultados del escaneo (snapshot de recursos)
-- ============================================================
CREATE TABLE IF NOT EXISTS scan_results (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    aws_account_id UUID NOT NULL REFERENCES aws_accounts(id) ON DELETE CASCADE,
    scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Datos en JSON: instancias EC2 idle, snapshots huérfanos, IPs libres
    idle_instances JSONB NOT NULL DEFAULT '[]',
    orphan_snapshots JSONB NOT NULL DEFAULT '[]',
    unassigned_eips JSONB NOT NULL DEFAULT '[]',
    -- Estimado de ahorro mensual en USD
    estimated_monthly_savings DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    region VARCHAR(50) NOT NULL DEFAULT 'us-east-1'
);

CREATE INDEX IF NOT EXISTS idx_scan_results_account ON scan_results(aws_account_id);
CREATE INDEX IF NOT EXISTS idx_scan_results_scanned_at ON scan_results(scanned_at DESC);

-- ============================================================
-- Tabla de auditoría: registra cada acción de "Aplicar ahorro"
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    aws_account_id UUID NOT NULL REFERENCES aws_accounts(id) ON DELETE CASCADE,
    -- Tipo de acción: STOP_INSTANCE | DELETE_SNAPSHOT | RELEASE_EIP
    action_type VARCHAR(50) NOT NULL,
    -- ID del recurso afectado en AWS
    resource_id VARCHAR(255) NOT NULL,
    -- Resultado: SUCCESS | FAILED
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    error_message TEXT,
    -- Ahorro estimado de esta acción específica en USD/mes
    estimated_saving DECIMAL(10, 2),
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_user ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_executed_at ON audit_log(executed_at DESC);

-- ============================================================
-- Función para actualizar updated_at automáticamente
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers para updated_at
CREATE TRIGGER update_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_aws_accounts_updated_at
    BEFORE UPDATE ON aws_accounts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- Usuario admin de prueba (contraseña: Admin1234!)
-- Hash generado con bcrypt cost=12
-- IMPORTANTE: Cambiar en producción
-- ============================================================
INSERT INTO users (email, hashed_password, full_name, is_superuser)
VALUES (
    'admin@cloudcustodian.io',
    '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQoeG6Lruj3vjPGga31lW',
    'Admin CloudCustodian',
    TRUE
) ON CONFLICT (email) DO NOTHING;
