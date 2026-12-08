"""
BASE DE DATOS - motor y sesiones (SQLAlchemy 2.0)
---------------------------------------------------------------

"""

from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from .config import get_settings


@lru_cache
def get_engine() -> Engine:
    url = get_settings().database_url
    opciones = {"pool_pre_ping": True, "pool_recycle": 1800}
    if str(url).startswith("mssql"):
        # Tiempos limite para que una base caida no deje colgada la API.
        opciones["connect_args"] = {"login_timeout": 10, "timeout": 20}
    return create_engine(url, **opciones)


@lru_cache
def _fabrica_sesiones() -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(), expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """Dependencia de FastAPI: una sesion por peticion, siempre se cierra."""
    with _fabrica_sesiones()() as sesion:
        yield sesion
