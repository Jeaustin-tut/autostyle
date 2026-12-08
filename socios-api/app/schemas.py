"""
ESQUEMAS - reglas de validacion de un socio comercial (las "restricciones")
---------------------------------------------------------------
"""

import re
from datetime import datetime
from decimal import Decimal, InvalidOperation

from pydantic import BaseModel, field_validator

TIPOS_SOCIO = (
    "Proveedor de productos",
    "Aseguradora",
    "Concesionaria",
    "Empresa de alquiler",
    "Taller aliado",
)
ESTADOS = ("Activo", "Inactivo")

_RE_CEDULA = re.compile(r"^3\d{9}$")
_RE_TELEFONO = re.compile(r"^\d{8}$")
_RE_CORREO = re.compile(
    r"^[A-Za-z0-9_%+\-]+(\.[A-Za-z0-9_%+\-]+)*@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}$"
)


def _texto(valor, mensaje: str) -> str:
    if not isinstance(valor, str):
        raise ValueError(mensaje)
    return valor


def _validar_estado(valor) -> str:
    valor = _texto(valor, "El estado debe ser texto.").strip()
    if valor not in ESTADOS:
        raise ValueError("El estado debe ser 'Activo' o 'Inactivo'.")
    return valor


class SocioEntrada(BaseModel):
    """Cuerpo de POST (crear) y PUT (editar). Los 7 campos son obligatorios,
    menos estado (si no viene, queda 'Activo')."""

    nombre: str
    tipo: str
    cedulaJuridica: str
    correo: str
    telefono: str
    porcentaje: Decimal
    estado: str = "Activo"

    @field_validator("nombre", mode="before")
    @classmethod
    def validar_nombre(cls, v):
        v = " ".join(_texto(v, "El nombre debe ser texto.").split())
        if len(v) < 3:
            raise ValueError("El nombre debe tener al menos 3 caracteres.")
        if len(v) > 100:
            raise ValueError("El nombre no puede pasar de 100 caracteres.")
        return v

    @field_validator("tipo", mode="before")
    @classmethod
    def validar_tipo(cls, v):
        v = _texto(v, "El tipo debe ser texto.").strip()
        if v not in TIPOS_SOCIO:
            raise ValueError("Tipo no valido. Opciones: " + ", ".join(TIPOS_SOCIO) + ".")
        return v

    @field_validator("cedulaJuridica", mode="before")
    @classmethod
    def validar_cedula(cls, v):
        limpia = re.sub(r"[\s\-]", "", _texto(v, "La cédula jurídica debe ser texto."))
        if not _RE_CEDULA.match(limpia):
            raise ValueError("La cédula jurídica debe tener 10 dígitos y empezar con 3 (ej. 3-101-456789).")
        return limpia

    @field_validator("correo", mode="before")
    @classmethod
    def validar_correo(cls, v):
        v = _texto(v, "El correo debe ser texto.").strip().lower()
        if len(v) > 150:
            raise ValueError("El correo no puede pasar de 150 caracteres.")
        if not _RE_CORREO.match(v):
            raise ValueError("El correo no tiene un formato válido.")
        return v

    @field_validator("telefono", mode="before")
    @classmethod
    def validar_telefono(cls, v):
        limpio = re.sub(r"[\s\-]", "", _texto(v, "El teléfono debe ser texto."))
        if limpio.startswith("+506"):
            limpio = limpio[4:]
        elif len(limpio) == 11 and limpio.startswith("506"):
            limpio = limpio[3:]
        if not _RE_TELEFONO.match(limpio):
            raise ValueError("El teléfono debe tener 8 dígitos (ej. 2234-5678).")
        return limpio

    @field_validator("porcentaje", mode="before")
    @classmethod
    def validar_porcentaje(cls, v):
        if isinstance(v, bool) or not isinstance(v, (int, float, str, Decimal)):
            raise ValueError("El porcentaje debe ser un número.")
        try:
            numero = Decimal(str(v).strip().replace(",", "."))
        except InvalidOperation:
            raise ValueError("El porcentaje debe ser un número.") from None
        if not numero.is_finite():
            raise ValueError("El porcentaje debe ser un número.")
        if numero < 0 or numero > 100:
            raise ValueError("El porcentaje debe estar entre 0 y 100.")
        if numero != numero.quantize(Decimal("0.01")):
            raise ValueError("El porcentaje admite máximo 2 decimales.")
        return numero.quantize(Decimal("0.01"))

    @field_validator("estado", mode="before")
    @classmethod
    def validar_estado(cls, v):
        return _validar_estado(v)


class EstadoEntrada(BaseModel):
    """Cuerpo de PATCH /{id}/estado."""

    estado: str

    @field_validator("estado", mode="before")
    @classmethod
    def validar_estado(cls, v):
        return _validar_estado(v)


class SocioSalida(BaseModel):
    socioId: int
    nombre: str
    tipo: str
    cedulaJuridica: str
    correo: str
    telefono: str
    porcentaje: float
    estado: str
    fechaCreacion: datetime
    fechaModificacion: datetime | None
    modificadoPor: str | None
