"""
CONFIGURACION - API de socios comerciales (Python / FastAPI)
---------------------------------------------------------------

"""

import os
from dataclasses import dataclass
from functools import lru_cache

from dotenv import load_dotenv
from sqlalchemy.engine import URL

load_dotenv()

LARGO_MINIMO_API_KEY = 16


class ConfiguracionInvalida(RuntimeError):
    """Falta algo obligatorio: se avisa al arrancar, no cuando ya hay trafico."""


@dataclass(frozen=True)
class Settings:
    api_key: str
    database_url: str | URL
    docs_habilitadas: bool


def _construir_url_bd() -> str | URL:
    # Atajo: una URL completa de SQLAlchemy (la usan las pruebas con SQLite).
    directa = os.getenv("DATABASE_URL")
    if directa:
        return directa

    servidor = os.getenv("DB_SERVER", "localhost")
    usuario = os.getenv("DB_USER")
    clave = os.getenv("DB_PASSWORD")
    if not usuario or not clave:
        raise ConfiguracionInvalida("Faltan DB_USER y/o DB_PASSWORD en las variables de entorno.")

    # Instancia con nombre (ej. DESKTOP-CD9KOPO\PUBLICADOR): SQL Server la
    # ubica por su nombre, asi que NO se manda puerto.
    puerto = None if "\\" in servidor else int(os.getenv("DB_PORT", "1433"))

    return URL.create(
        "mssql+pymssql",
        username=usuario,
        password=clave,
        host=servidor,
        port=puerto,
        database=os.getenv("DB_DATABASE", "AutoStyleDB"),
    )


@lru_cache
def get_settings() -> Settings:
    api_key = os.getenv("SOCIOS_API_KEY", "")
    if len(api_key) < LARGO_MINIMO_API_KEY:
        raise ConfiguracionInvalida(
            f"SOCIOS_API_KEY es obligatoria y debe tener al menos {LARGO_MINIMO_API_KEY} caracteres."
        )
    return Settings(
        api_key=api_key,
        database_url=_construir_url_bd(),
        docs_habilitadas=os.getenv("SOCIOS_API_DOCS", "1") != "0",
    )
