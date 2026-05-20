# ☁️ CloudCustodian — Optimizador de Costos AWS

**CloudCustodian** es un SaaS MVP que detecta recursos cloud ociosos en tu cuenta AWS y automatiza el ahorro. Identifica instancias EC2 con bajo uso de CPU, snapshots de EBS sin volumen de origen e IPs elásticas no asignadas — con un estimado de ahorro mensual en USD.

---

## 📐 Arquitectura

```
┌─────────────────────────────────────────────────────────────┐
│                        CLIENTE                              │
│   Next.js 14 (App Router) + Tailwind CSS + NextAuth        │
│   Deploy: Vercel                                            │
└─────────────────┬───────────────────────────────────────────┘
                  │ HTTPS / REST
┌─────────────────▼───────────────────────────────────────────┐
│                       BACKEND                               │
│   FastAPI + SQLAlchemy Async + boto3                        │
│   Deploy: Railway                                           │
└──────┬──────────────────────────────────┬───────────────────┘
       │                                  │
┌──────▼──────────┐              ┌────────▼────────┐
│   PostgreSQL    │              │     Redis        │
│   (Neon)        │              │   (Upstash)      │
│   Metadata +    │              │   Credenciales   │
│   Auditoría     │              │   AES-256 24h    │
└─────────────────┘              └─────────────────┘
```

### Stack completo

| Capa | Tecnología |
|---|---|
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS |
| Autenticación | NextAuth.js v4 (Credentials Provider) |
| Backend | FastAPI, Python 3.12, SQLAlchemy 2.0 async |
| Base de datos | PostgreSQL (Neon serverless) |
| Caché / Sesiones | Redis (Upstash) |
| Cifrado | Fernet (AES-128-CBC + HMAC-SHA256 = "AES-256 pattern") |
| AWS SDK | boto3 (EC2, CloudWatch, STS) |

---

## 🔒 Modelo de seguridad de credenciales AWS

```
Usuario ingresa keys  →  FastAPI valida con STS
        ↓
Fernet.encrypt(keys) con ENCRYPTION_KEY de entorno
        ↓
Redis.setex(key, 86400, encrypted_token)  ← TTL 24h
        ↓
Solo session_key (UUID) viaja al frontend
        ↓
En cada request: Redis.get(session_key) → Fernet.decrypt() → boto3
        ↓
Las keys NUNCA tocan PostgreSQL ni aparecen en logs
```

---

## 📁 Estructura del proyecto

```
cloudcustodian/
├── backend/
│   ├── app/
│   │   ├── api/v1/
│   │   │   ├── auth.py          # POST /auth/login, /auth/register
│   │   │   └── aws.py           # POST /aws/connect, GET /aws/scan, POST /aws/apply
│   │   ├── core/
│   │   │   ├── config.py        # Settings con Pydantic
│   │   │   ├── database.py      # SQLAlchemy + Redis pools
│   │   │   └── security.py      # Cifrado AES-256 (Fernet)
│   │   ├── models/models.py     # ORM: User, AWSAccount, ScanResult, AuditLog
│   │   ├── schemas/schemas.py   # Pydantic: validación request/response
│   │   ├── services/
│   │   │   ├── auth_service.py         # JWT, bcrypt
│   │   │   ├── aws_service.py          # boto3: EC2, CloudWatch, STS
│   │   │   └── credentials_service.py  # Almacén cifrado en Redis
│   │   └── main.py              # FastAPI app, CORS, routers
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── (auth)/login/page.tsx      # Pantalla de login
│   │   │   ├── (dashboard)/
│   │   │   │   ├── layout.tsx             # Layout protegido con sesión
│   │   │   │   ├── dashboard/page.tsx     # Dashboard principal
│   │   │   │   └── connect/page.tsx       # Conectar cuenta AWS
│   │   │   ├── api/auth/nextauth/route.ts # Handler NextAuth
│   │   │   └── layout.tsx                 # Root layout
│   │   ├── components/
│   │   │   ├── dashboard/
│   │   │   │   ├── DashboardNav.tsx       # Sidebar de navegación
│   │   │   │   └── DashboardPanel.tsx     # Tablas + botón "Aplicar ahorro"
│   │   │   └── ui/
│   │   │       ├── Providers.tsx          # SessionProvider + Toaster
│   │   │       └── index.tsx              # Spinner, Badge, etc.
│   │   ├── lib/api.ts                     # Cliente axios + tipos TS
│   │   └── types/next-auth.d.ts          # Extensión de tipos NextAuth
│   └── Dockerfile
├── scripts/schema.sql             # DDL PostgreSQL completo
├── docker-compose.yml             # Desarrollo local completo
├── .env.example                   # Plantilla de variables de entorno
└── README.md
```

---

## 🚀 Deploy en producción

### Prerrequisitos

1. Cuenta en [Neon](https://neon.tech) (PostgreSQL serverless gratuito)
2. Cuenta en [Upstash](https://upstash.com) (Redis serverless gratuito)
3. Cuenta en [Railway](https://railway.app) (backend FastAPI)
4. Cuenta en [Vercel](https://vercel.com) (frontend Next.js)

---

### 1️⃣ Base de datos — Neon (PostgreSQL)

```bash
# 1. Crear proyecto en https://neon.tech
# 2. Copiar la connection string del dashboard:
#    postgresql://user:pass@ep-xxx.us-east-2.aws.neon.tech/cloudcustodian?sslmode=require

# 3. Ejecutar el schema inicial (desde la consola SQL de Neon o psql):
psql "postgresql://user:pass@ep-xxx..." -f scripts/schema.sql
```

---

### 2️⃣ Redis — Upstash

```bash
# 1. Crear database en https://upstash.com → Redis → Create Database
# 2. Elegir región cercana a tu backend Railway
# 3. Copiar la URL TLS:
#    rediss://default:password@us1-xxx.upstash.io:6380
```

---

### 3️⃣ Backend — Railway

```bash
# 1. Instalar Railway CLI
npm install -g @railway/cli

# 2. Login y crear proyecto
railway login
cd cloudcustodian
railway init

# 3. Configurar el directorio raíz del servicio backend
# En el dashboard Railway: Settings → Root Directory → /backend

# 4. Agregar variables de entorno en Railway (Settings → Variables):
DATABASE_URL=postgresql://...   # desde Neon
REDIS_URL=rediss://...          # desde Upstash
ENCRYPTION_KEY=<generada abajo>
SECRET_KEY=<generada abajo>
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
ALLOWED_ORIGINS=https://tu-app.vercel.app
CREDENTIALS_TTL_SECONDS=86400
ENVIRONMENT=production

# Generar ENCRYPTION_KEY:
python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

# Generar SECRET_KEY:
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

# 5. Deploy
railway up

# 6. Obtener URL del backend (ej: https://cloudcustodian-backend.up.railway.app)
railway domain
```

**Configuración del Dockerfile en Railway:**
Railway detecta automáticamente el Dockerfile en `/backend`. El comando de inicio es:
```
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

---

### 4️⃣ Frontend — Vercel

```bash
# 1. Instalar Vercel CLI
npm install -g vercel

# 2. Desde la carpeta frontend:
cd frontend
vercel

# Seleccionar:
# - Framework: Next.js
# - Root directory: ./  (ya estamos en /frontend)

# 3. Agregar variables de entorno en Vercel (Dashboard → Settings → Environment Variables):
NEXTAUTH_URL=https://tu-app.vercel.app
NEXTAUTH_SECRET=<genera con: openssl rand -base64 32>
NEXT_PUBLIC_API_URL=https://cloudcustodian-backend.up.railway.app
BACKEND_URL=https://cloudcustodian-backend.up.railway.app

# 4. Re-deploy con las variables:
vercel --prod
```

**Alternativa: Deploy desde GitHub**
1. Push el código a GitHub
2. Importar repositorio en [vercel.com/new](https://vercel.com/new)
3. Configurar **Root Directory** → `frontend`
4. Agregar las variables de entorno
5. Deploy automático en cada push a `main`

---

## 💻 Desarrollo local con Docker Compose

```bash
# 1. Clonar el repositorio
git clone https://github.com/tu-usuario/cloudcustodian.git
cd cloudcustodian

# 2. Copiar y configurar variables de entorno
cp .env.example .env

# Editar .env con tus valores:
# - ENCRYPTION_KEY: python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
# - SECRET_KEY: python3 -c "import secrets; print(secrets.token_urlsafe(64))"
# - NEXTAUTH_SECRET: openssl rand -base64 32
# (Las URLs de DB y Redis se sobreescriben en docker-compose para dev local)

# 3. Levantar todos los servicios
docker-compose up --build

# 4. Verificar que todo está corriendo:
# Frontend:  http://localhost:3000
# Backend:   http://localhost:8000/docs
# API Docs:  http://localhost:8000/redoc

# 5. Credenciales de prueba (creadas por schema.sql):
# Email:    admin@cloudcustodian.io
# Password: Admin1234!
```

---

## 🛠 Desarrollo local sin Docker

### Backend

```bash
cd backend

# Crear entorno virtual Python
python3.12 -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate

# Instalar dependencias
pip install -r requirements.txt

# Configurar .env (en la carpeta backend/)
cp ../.env.example .env
# Editar DATABASE_URL y REDIS_URL para apuntar a tus servicios locales

# Ejecutar migraciones (aplicar schema.sql manualmente o con psql)
psql $DATABASE_URL -f ../scripts/schema.sql

# Iniciar servidor en modo desarrollo
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### Frontend

```bash
cd frontend

# Instalar dependencias
npm install

# Configurar variables de entorno
cp ../.env.example .env.local
# Editar NEXTAUTH_URL, NEXTAUTH_SECRET, NEXT_PUBLIC_API_URL, BACKEND_URL

# Iniciar en modo desarrollo
npm run dev
```

---

## 🔌 Endpoints de la API

| Método | Ruta | Descripción |
|--------|------|-------------|
| `POST` | `/api/v1/auth/login` | Login con email y password → JWT |
| `POST` | `/api/v1/auth/register` | Crear nuevo usuario |
| `GET`  | `/api/v1/auth/me` | Perfil del usuario autenticado |
| `POST` | `/api/v1/aws/connect` | Validar y cifrar credenciales AWS |
| `GET`  | `/api/v1/aws/scan` | Escanear recursos y calcular ahorro |
| `POST` | `/api/v1/aws/apply` | Aplicar acciones de optimización |
| `DELETE` | `/api/v1/aws/disconnect` | Eliminar credenciales de Redis |
| `GET`  | `/health` | Health check para load balancers |

Documentación interactiva disponible en `/docs` (solo en modo `development`).

---

## 🧱 Permisos IAM mínimos requeridos

Crea un usuario IAM con la siguiente política inline en tu cuenta AWS:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CloudCustodianReadOnly",
      "Effect": "Allow",
      "Action": [
        "ec2:DescribeInstances",
        "ec2:DescribeSnapshots",
        "ec2:DescribeAddresses",
        "ec2:DescribeVolumes",
        "cloudwatch:GetMetricStatistics",
        "sts:GetCallerIdentity"
      ],
      "Resource": "*"
    },
    {
      "Sid": "CloudCustodianOptimize",
      "Effect": "Allow",
      "Action": [
        "ec2:StopInstances",
        "ec2:DeleteSnapshot",
        "ec2:ReleaseAddress"
      ],
      "Resource": "*"
    }
  ]
}
```

> ⚠️ **Nunca uses credenciales de root de AWS.** Siempre usa un usuario IAM con permisos mínimos.

---

## 🏗 Variables de entorno — Referencia completa

### Backend (`backend/.env`)

| Variable | Requerida | Descripción |
|----------|-----------|-------------|
| `DATABASE_URL` | ✅ | URL PostgreSQL (Neon) |
| `REDIS_URL` | ✅ | URL Redis (Upstash, usar `rediss://` para TLS) |
| `ENCRYPTION_KEY` | ✅ | Clave Fernet base64 para AES-256. Genera con `Fernet.generate_key()` |
| `SECRET_KEY` | ✅ | Clave secreta JWT. Mínimo 32 chars. |
| `ALGORITHM` | ❌ | Algoritmo JWT. Default: `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | ❌ | TTL del JWT. Default: `60` |
| `ALLOWED_ORIGINS` | ✅ | Orígenes CORS separados por coma |
| `CREDENTIALS_TTL_SECONDS` | ❌ | TTL credenciales en Redis. Default: `86400` (24h) |
| `ENVIRONMENT` | ❌ | `development` o `production`. Default: `development` |

### Frontend (`frontend/.env.local`)

| Variable | Requerida | Descripción |
|----------|-----------|-------------|
| `NEXTAUTH_URL` | ✅ | URL completa del frontend (ej: `https://app.vercel.app`) |
| `NEXTAUTH_SECRET` | ✅ | Secret para cifrar sesiones NextAuth. `openssl rand -base64 32` |
| `NEXT_PUBLIC_API_URL` | ✅ | URL pública del backend (para el cliente) |
| `BACKEND_URL` | ✅ | URL del backend (para SSR / server components) |

---

## 🧪 Pruebas rápidas con curl

```bash
# Variables
API="http://localhost:8000/api/v1"
EMAIL="admin@cloudcustodian.io"
PASS="Admin1234!"

# 1. Login
TOKEN=$(curl -s -X POST "$API/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" | jq -r '.access_token')

echo "Token: $TOKEN"

# 2. Conectar cuenta AWS (usa tus credenciales reales)
SESSION=$(curl -s -X POST "$API/aws/connect" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "access_key_id": "AKIAIOSFODNN7EXAMPLE",
    "secret_access_key": "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    "region": "us-east-1"
  }' | jq -r '.session_key')

echo "Session Key: $SESSION"

# 3. Escanear recursos
curl -s -X GET "$API/aws/scan?session_key=$SESSION" \
  -H "Authorization: Bearer $TOKEN" | jq '.total_estimated_monthly_savings'

# 4. Aplicar ahorro (ejemplo)
curl -s -X POST "$API/aws/apply" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"session_key\": \"$SESSION\",
    \"stop_instances\": [\"i-1234567890abcdef0\"],
    \"delete_snapshots\": [],
    \"release_eips\": []
  }" | jq
```

---

## 🔄 Roadmap post-MVP

- [ ] Soporte multi-región (escaneo en paralelo con asyncio)
- [ ] Soporte GCP y Azure
- [ ] Notificaciones por email (SendGrid) cuando el ahorro supera un umbral
- [ ] Modo "solo lectura" vs "acción" con control de permisos
- [ ] Historial de ahorros con gráficos Recharts
- [ ] Recomendaciones de rightsizing (cambiar tipo de instancia)
- [ ] Integración con AWS Cost Explorer para datos reales de costo
- [ ] Programar escaneos automáticos con cron (APScheduler)
- [ ] Exportar reporte PDF de ahorros

---

## 🤝 Contribuir

1. Fork del repositorio
2. Crear rama feature: `git checkout -b feature/soporte-gcp`
3. Commit con mensaje descriptivo: `git commit -m "feat: agrega soporte para GCP Compute Engine"`
4. Push: `git push origin feature/soporte-gcp`
5. Abrir Pull Request con descripción detallada

---

## 📄 Licencia

MIT License — Libre para uso comercial y personal.

---

> **CloudCustodian** — Hecho con ☁️ y 💚 para equipos de ingeniería que quieren controlar su factura AWS sin perder tiempo buscando recursos huérfanos.
