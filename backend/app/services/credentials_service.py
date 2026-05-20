"""
CloudCustodian - Servicio de credenciales Redis
Almacena y recupera credenciales AWS cifradas con AES-256.

POLÍTICA DE SEGURIDAD:
- Las credenciales se cifran ANTES de escribir en Redis
- Se descifran solo en el momento de uso con boto3
- TTL máximo: 24 horas (86400 segundos)
- Las claves Redis usan UUIDs para evitar predicción
"""

import secrets
import logging
from typing import Optional

from app.core.database import get_redis
from app.core.security import get_encryptor
from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

# Prefijo de claves en Redis
REDIS_CREDS_PREFIX = "creds"


def _build_redis_key(session_key: str) -> str:
    """Construye la clave Redis para un session_key dado."""
    return f"{REDIS_CREDS_PREFIX}:{session_key}"


async def store_credentials(credentials: dict) -> str:
    """
    Cifra y almacena credenciales AWS en Redis.

    Args:
        credentials: dict con access_key_id, secret_access_key, region

    Returns:
        session_key: identificador de sesión para recuperar las credenciales
    """
    # Generar un session_key aleatorio seguro (UUID v4 hex)
    session_key = secrets.token_urlsafe(32)
    redis_key = _build_redis_key(session_key)

    # Cifrar con AES-256 antes de escribir en Redis
    encryptor = get_encryptor()
    encrypted_token = encryptor.encrypt(credentials)

    # Almacenar con TTL de 24 horas
    redis = await get_redis()
    await redis.setex(
        name=redis_key,
        time=settings.CREDENTIALS_TTL_SECONDS,
        value=encrypted_token,
    )

    logger.info(f"Credenciales almacenadas en Redis (key: {session_key[:8]}...)")
    return session_key


async def retrieve_credentials(session_key: str) -> Optional[dict]:
    """
    Recupera y descifra credenciales desde Redis.

    Args:
        session_key: Identificador retornado por store_credentials

    Returns:
        dict con credenciales o None si expiró/no existe
    """
    redis_key = _build_redis_key(session_key)
    redis = await get_redis()

    encrypted_token = await redis.get(redis_key)
    if not encrypted_token:
        logger.warning(f"Sesión no encontrada o expirada: {session_key[:8]}...")
        return None

    # Descifrar
    encryptor = get_encryptor()
    credentials = encryptor.decrypt(encrypted_token)

    if credentials is None:
        logger.warning("Token de credenciales inválido en Redis")
        return None

    return credentials


async def delete_credentials(session_key: str) -> bool:
    """
    Elimina credenciales de Redis (logout o revocación explícita).

    Args:
        session_key: Identificador de sesión a eliminar

    Returns:
        True si se eliminó, False si no existía
    """
    redis_key = _build_redis_key(session_key)
    redis = await get_redis()
    deleted = await redis.delete(redis_key)
    return deleted > 0


async def get_credentials_ttl(session_key: str) -> Optional[int]:
    """
    Retorna el TTL restante en segundos de las credenciales.

    Returns:
        Segundos restantes o None si no existe
    """
    redis_key = _build_redis_key(session_key)
    redis = await get_redis()
    ttl = await redis.ttl(redis_key)
    return ttl if ttl > 0 else None
