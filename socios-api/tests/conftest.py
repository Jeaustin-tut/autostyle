"""
Pruebas de la API de socios. Usan SQLite en memoria (no tocan SQL Server)
y una API key de mentira; las restricciones que SQLite no puede revisar
(patrones LIKE de la tabla real) las cubre la validacion de la API.
"""

import os

# Antes de importar la app: ajustes de prueba.
os.environ["SOCIOS_API_KEY"] = "llave-de-prueba-1234567890"
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SOCIOS_API_DOCS"] = "1"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import get_db
from app.main import app
from app.models import Base

LLAVE = os.environ["SOCIOS_API_KEY"]


@pytest.fixture()
def cliente():
    motor = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(motor)
    fabrica = sessionmaker(bind=motor, expire_on_commit=False)

    def _db():
        with fabrica() as sesion:
            yield sesion

    app.dependency_overrides[get_db] = _db
    with TestClient(app) as c:
        c.headers.update({"X-API-Key": LLAVE, "X-Modificado-Por": "dueno@autostyle.test"})
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def socio_valido():
    return {
        "nombre": "Seguros Pura Vida S.A.",
        "tipo": "Aseguradora",
        "cedulaJuridica": "3-101-987654",
        "correo": "Alianzas@SegurosPuraVida.example",
        "telefono": "2200-1122",
        "porcentaje": 10,
    }
