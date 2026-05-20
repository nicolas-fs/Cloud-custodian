"""
CloudCustodian - Configuración centralizada
Carga variables de entorno con validación vía Pydantic Settings
"""

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import AnyUrl, field_validator
import secrets


class Settings(BaseSettings):
    # ----- Identificación de la aplicación -----
    APP_NAME: str = "CloudCustodian API"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    # ----- Base de datos -----
    DATABASE_URL: str

    # ----- Redis -----
    REDIS_URL: str

    # ----- Seguridad: clave Fernet para AES-256 -----
    # CRÍTICO: Esta clave nunca debe loguearse ni exponerse
    ENCRYPTION_KEY: str

    # ----- JWT -----
    SECRET_KEY: str = secrets.token_urlsafe(32)
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    # ----- CORS -----
    ALLOWED_ORIGINS: str = "http://localhost:3000"

    # ----- TTL de credenciales AWS en Redis (segundos) -----
    CREDENTIALS_TTL_SECONDS: int = 86400  # 24 horas

    @property
    def allowed_origins_list(self) -> list[str]:
        """Convierte la cadena CSV de orígenes en lista."""
        return [origin.strip() for origin in self.ALLOWED_ORIGINS.split(",")]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )


@lru_cache()
def get_settings() -> Settings:
    """
    Instancia de configuración con caché (singleton).
    Usar como dependencia de FastAPI: Depends(get_settings)
    """
    return Settings()
