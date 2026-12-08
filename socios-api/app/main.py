"""
API DE SOCIOS COMERCIALES - AutoStyle Detailing (Python / FastAPI)
---------------------------------------------------------------

"""

import logging

from fastapi import FastAPI
from sqlalchemy import text

from .config import get_settings
from .database import get_engine
from .errores import registrar_manejadores
from .routers import socios

logging.basicConfig(level=logging.INFO, format="[%(name)s] %(message)s")


def crear_app() -> FastAPI:
    ajustes = get_settings()  # falla YA (al arrancar) si falta la API key o la clave de la base
    app = FastAPI(
        title="AutoStyle - API de socios comerciales",
        version="1.0.0",
        description="Crea y administra los socios comerciales de AutoStyle Detailing. "
        "Todas las rutas de /api/socios piden el header X-API-Key.",
        docs_url="/docs" if ajustes.docs_habilitadas else None,
        redoc_url=None,
        openapi_url="/openapi.json" if ajustes.docs_habilitadas else None,
    )
    registrar_manejadores(app)
    app.include_router(socios.router)

    @app.get("/salud", tags=["Estado"], summary="Esta viva la API y llega a la base de datos?")
    def salud():
   
      
        try:
            with get_engine().connect() as conexion:
                conexion.execute(text("SELECT 1"))
            base = "ok"
        except Exception:  # noqa: BLE001 - cualquier falla de conexion cuenta como "error"
            base = "error"
        return {"servicio": "socios-api", "estado": "ok", "baseDatos": base}

    return app


app = crear_app()
