"""
CloudCustodian - Conexiones a base de datos y Redis
Gestiona el pool de conexiones SQLAlchemy async y el cliente Redis
"""

from typing import AsyncGenerator
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
import redis.asyncio as aioredis
import logging

from app.core.config import get_settings

logger = logging.getLogger(__name__)

settings = get_settings()


# ============================================================
# SQLAlchemy - PostgreSQL (Neon)
# ============================================================

# Convertir URL postgres:// -> postgresql+asyncpg:// para async
def _build_async_db_url(url: str) -> str:
    """Adapta la URL de conexión para el driver async asyncpg."""
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+asyncpg://", 1)
    elif url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
    return url


engine = create_async_engine(
    _build_async_db_url(settings.DATABASE_URL),
    echo=settings.ENVIRONMENT == "development",  # Solo SQL logs en dev
    pool_size=5,
    max_overflow=10,
    pool_pre_ping=True,  # Verifica conexiones antes de usarlas
)

AsyncSessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    """Base para todos los modelos SQLAlchemy."""
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """
    Dependencia de FastAPI para obtener sesión de base de datos.
    Garantiza cierre correcto incluso en caso de excepción.
    """
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


# ============================================================
# Redis (Upstash)
# ============================================================

_redis_client: aioredis.Redis | None = None


async def get_redis() -> aioredis.Redis:
    """
    Retorna el cliente Redis singleton.
    Configura TLS automáticamente si la URL usa rediss://
    """
    global _redis_client
    if _redis_client is None:
        url = settings.REDIS_URL
        # Upstash usa TLS (rediss://), redis.asyncio lo maneja automáticamente
        _redis_client = aioredis.from_url(
            url,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=5,
            socket_timeout=5,
        )
        # Verificar conexión al inicializar
        try:
            await _redis_client.ping()
            logger.info("Conexión a Redis establecida correctamente")
        except Exception as e:
            logger.error(f"Error conectando a Redis: {type(e).__name__}")
            _redis_client = None
            raise

    return _redis_client


async def close_redis():
    """Cierra la conexión a Redis al apagar la aplicación."""
    global _redis_client
    if _redis_client:
        await _redis_client.aclose()
        _redis_client = None
