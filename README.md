# AutoStyle Detailing

Sistema completo para la gestión de un negocio de detallado de autos: sitio público, cuenta de clientes, cotizador con carrito, pedidos, pagos en línea, panel administrativo y APIs para socios comerciales.

El proyecto está organizado como un **monorepo** con cinco servicios y dos bases de datos SQL Server.

## Servicios

| Carpeta | Tecnología | Puerto | Función |
|---|---|---|---|
| `autostyle-app` | Node.js + Express | `3000` | Sistema principal: web pública, panel del dueño, API y app Android (Capacitor) |
| `socios-api` | Python + FastAPI | `8000` | Administración interna de socios comerciales (CRUD) |
| `api-para-socios` | C# / ASP.NET Core (.NET 8) | `5100` | API pública que AutoStyle expone a sus socios |
| `banco-simulado` | Node.js (sin dependencias) | `4000` | Banco de prueba para pagos con tarjeta y SINPE Móvil |
| `tse-simulado` | Node.js + Express | `4100` | Simulación del TSE para consultar identidad por cédula/DIMEX |

## Arquitectura

```text
Cliente web / App Android
        │
        ▼
autostyle-app :3000 ──────────────► SQL Server (AutoStyleDB)
        │
        ├──► banco-simulado :4000
        ├──► tse-simulado :4100 ───► SQL Server (TSE_Simulado)
        ├──► socios-api :8000 ─────► SQL Server (AutoStyleDB)
        ├──► PayPal
        ├──► BCCR (tipo de cambio)
        └──► SMTP (correos)

api-para-socios :5100 ────────────► SQL Server (AutoStyleDB)
```

## Estructura del repositorio

```text
autostyle-app/       Node.js + Express + frontend + Android (Capacitor)
socios-api/          Python + FastAPI + SQLAlchemy
api-para-socios/     C# / ASP.NET Core
banco-simulado/      Node.js, sin dependencias
tse-simulado/        Node.js + Express + SQL Server
```

Cada servicio incluye su colección de Postman en la carpeta `postman/`.

## Requisitos

- Git
- Node.js 20 o superior
- Python 3.11 o superior
- .NET 8 SDK
- SQL Server 2019 o superior (local, Express, Docker o Azure SQL)
- Opcional para funciones externas: cuenta SMTP, token del BCCR y credenciales de PayPal sandbox

## Bases de datos

- **`AutoStyleDB`**: base principal del negocio.
- **`TSE_Simulado`**: base del TSE simulado.

> **Importante:** el esquema base de `AutoStyleDB` **no está incluido en el repositorio**. En `autostyle-app/sql/` están las migraciones y scripts de mantenimiento, pero no los `CREATE TABLE` de las tablas base (`Servicios`, `Clientes`, `Vehiculos`, `Usuarios`, etc.). Para levantar una base nueva necesitas un respaldo o generar el script desde una instalación existente con SQL Server Management Studio (Tasks → Generate Scripts), y luego aplicar las migraciones de `autostyle-app/sql/` según lo indicado en cada archivo.

Para el TSE simulado sí está el script completo:

```text
tse-simulado/sql/crear_tse_simulado.sql
```

## Configuración

Copia los archivos de ejemplo y completa los valores:

```powershell
# Aplicación principal
Copy-Item autostyle-app/.env.example autostyle-app/.env

# API de socios (Python)
Copy-Item socios-api/.env.example socios-api/.env

# TSE simulado
Copy-Item tse-simulado/.env.example tse-simulado/.env

# API para socios (C#)
Copy-Item api-para-socios/appsettings.Local.example.json api-para-socios/appsettings.Local.json
```

Genera secretos seguros:

```powershell
# JWT_SECRET
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# ENCRYPTION_KEY (32 bytes en base64)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

> Los archivos `.env` y `appsettings.Local.json` están en `.gitignore`. **No los subas al repositorio.**

## Instalación y ejecución

### 1. Banco simulado

```powershell
cd banco-simulado
npm start
# http://localhost:4000
```

### 2. TSE simulado

```powershell
cd tse-simulado
npm install
npm start
# http://localhost:4100
```

### 3. API de socios (Python)

```powershell
cd socios-api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
# Documentación: http://localhost:8000/docs
```

### 4. API para socios (C#)

```powershell
cd api-para-socios
dotnet run
# http://localhost:5100
```

### 5. Aplicación principal

```powershell
cd autostyle-app
npm install
npm run dev
# Sitio:  http://localhost:3000
# Panel:  http://localhost:3000/admin
```

## Pruebas

```powershell
# Banco simulado
cd banco-simulado
npm test

# TSE simulado
cd tse-simulado
npm test

# API de socios (Python)
cd socios-api
.\.venv\Scripts\Activate.ps1
pip install pytest httpx
pytest
```

`autostyle-app` y `api-para-socios` no incluyen pruebas automatizadas por ahora.

## Variables de entorno principales

### `autostyle-app/.env`

| Variable | Descripción |
|---|---|
| `PORT` | Puerto del servidor (default `3000`) |
| `APP_PUBLIC_URL` | URL pública usada por PayPal para volver al sitio |
| `DB_*` | Conexión a SQL Server (`DB_SERVER`, `DB_PORT`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD`, `DB_ENCRYPT`) |
| `JWT_SECRET` | Firma de los tokens del panel |
| `ENCRYPTION_KEY` | Llave AES-256-GCM (32 bytes en base64) para cifrar datos sensibles |
| `SMTP_*` | Correo saliente para recuperación de clave y MFA |
| `SOCIOS_API_URL` / `SOCIOS_API_KEY` | Conexión interna con `socios-api` |
| `BANCO_API_URL` / `BANCO_API_KEY` | Conexión con el banco simulado |
| `TSE_API_URL` / `TSE_API_KEY` | Conexión con el TSE simulado |
| `BCCR_*` | Token y opciones del tipo de cambio del BCCR |
| `PAYPAL_*` | Credenciales de PayPal (`sandbox` o `live`) |

### `socios-api/.env`

`SOCIOS_API_KEY`, `DB_SERVER`, `DB_PORT`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD` y `SOCIOS_API_DOCS`.

### `tse-simulado/.env`

`TSE_PORT`, `TSE_API_KEY`, `TSE_DB_SERVER`, `TSE_DB_DATABASE`, `TSE_DB_USER` y `TSE_DB_PASSWORD`.

## Seguridad

- No versionar `.env`, `appsettings.Local.json` ni llaves privadas.
- Rotar las claves si alguna vez se compartió el proyecto con esos archivos.
- En producción usar HTTPS, restringir CORS, activar `DB_ENCRYPT=true` si es Azure SQL y usar secretos largos y aleatorios.
- `banco-simulado` y `tse-simulado` son **simuladores para desarrollo/demo**. No deben usarse para cobrar tarjetas reales ni para validar identidad real.
- Cambiar las llaves de demostración (`autostyle-comercio-demo-2026`, `autostyle-tse-demo-2026` y las de `sql/migracion_socios_api.sql`) antes de publicar el sistema.

## Despliegue

La app Android apunta al backend configurado en `autostyle-app/public/config.js`. Si cambias de dominio o de servidor, actualiza esa URL y vuelve a compilar el APK.

Actualmente no hay `Dockerfile` ni `docker-compose` en el repositorio. Para hostear los cinco servicios se recomienda contenedores y un proxy con HTTPS (por ejemplo, Docker Compose + Caddy) o servicios administrados en Azure, manteniendo `socios-api`, `banco-simulado` y `tse-simulado` en la red interna.
