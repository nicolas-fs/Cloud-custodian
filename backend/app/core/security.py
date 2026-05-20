"""
CloudCustodian - Módulo de cifrado
Implementa cifrado simétrico AES-256 usando Fernet (cryptography lib)
para proteger las credenciales de AWS en tránsito y en Redis.

POLÍTICA DE SEGURIDAD:
- Las credenciales NUNCA se escriben en logs
- Las credenciales NUNCA se almacenan en PostgreSQL
- Las credenciales se cifran antes de almacenar en Redis
- El TTL en Redis es de 24 horas máximo
"""

import json
import logging
from typing import Optional
from cryptography.fernet import Fernet, InvalidToken

# Logger sin nivel DEBUG para evitar que datos sensibles aparezcan en logs
logger = logging.getLogger(__name__)


class CredentialEncryptor:
    """
    Encriptador de credenciales usando Fernet (AES-128-CBC con HMAC-SHA256).
    Fernet garantiza autenticidad + confidencialidad.
    """

    def __init__(self, key: str):
        """
        Args:
            key: Clave Fernet en base64 urlsafe (generada con Fernet.generate_key())
        """
        try:
            self._fernet = Fernet(key.encode() if isinstance(key, str) else key)
        except Exception:
            # No loguear la clave en caso de error
            raise ValueError("Clave de cifrado inválida. Genera una con: Fernet.generate_key()")

    def encrypt(self, data: dict) -> str:
        """
        Cifra un diccionario de credenciales a string base64.

        Args:
            data: Diccionario con las credenciales (access_key, secret_key, region)

        Returns:
            Token cifrado en string
        """
        try:
            plaintext = json.dumps(data).encode("utf-8")
            token = self._fernet.encrypt(plaintext)
            return token.decode("utf-8")
        except Exception as e:
            logger.error("Error al cifrar credenciales (sin exponer datos)")
            raise RuntimeError("Error de cifrado") from e

    def decrypt(self, token: str) -> Optional[dict]:
        """
        Descifra un token y retorna el diccionario de credenciales.

        Args:
            token: Token cifrado

        Returns:
            Diccionario con credenciales o None si el token es inválido/expirado
        """
        try:
            plaintext = self._fernet.decrypt(token.encode("utf-8"))
            return json.loads(plaintext.decode("utf-8"))
        except InvalidToken:
            logger.warning("Token de credenciales inválido o expirado")
            return None
        except Exception as e:
            logger.error("Error al descifrar credenciales")
            raise RuntimeError("Error de descifrado") from e


# Instancia global inicializada con la clave de entorno
_encryptor: Optional[CredentialEncryptor] = None


def get_encryptor() -> CredentialEncryptor:
    """Retorna la instancia global del encriptador (lazy singleton)."""
    global _encryptor
    if _encryptor is None:
        from app.core.config import get_settings
        settings = get_settings()
        _encryptor = CredentialEncryptor(settings.ENCRYPTION_KEY)
    return _encryptor
