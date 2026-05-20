"""
CloudCustodian API - Aplicación principal FastAPI
Punto de entrada del backend. Configura CORS, routers y lifecycle hooks.
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.database import close_redis
from app.api.v1.auth import router as auth_router
from app.api.v1.aws import router as aws_router

# Configuración de logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)
settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Gestión del ciclo de vida de la aplicación (startup/shutdown)."""
    # Startup
    logger.info(f"🚀 CloudCustodian API arrancando en modo: {settings.ENVIRONMENT}")
    yield
    # Shutdown
    await close_redis()
    logger.info("👋 CloudCustodian API apagada correctamente")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "API de CloudCustodian: plataforma SaaS para optimización de costos cloud AWS. "
        "Detecta recursos ociosos y automatiza el ahorro."
    ),
    docs_url="/docs" if settings.ENVIRONMENT == "development" else None,
    redoc_url="/redoc" if settings.ENVIRONMENT == "development" else None,
    lifespan=lifespan,
)

# ============================================================
# Middleware CORS
# ============================================================
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============================================================
# Routers
# ============================================================
API_PREFIX = "/api/v1"

app.include_router(auth_router, prefix=API_PREFIX)
app.include_router(aws_router, prefix=API_PREFIX)


# ============================================================
# Health check
# ============================================================
@app.get("/health", tags=["Health"])
async def health_check():
    """Endpoint de verificación de salud para load balancers."""
    return JSONResponse({"status": "healthy", "version": settings.APP_VERSION})


@app.get("/", tags=["Root"])
async def root():
    return {"message": "CloudCustodian API", "docs": "/docs"}
