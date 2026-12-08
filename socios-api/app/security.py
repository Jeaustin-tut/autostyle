"""
SEGURIDAD - quien puede hablar con esta API
---------------------------------------------------------------
Esta API NO es publica: solo el backend de Node le habla. Cada
peticion tiene que traer el header

    X-API-Key: <el mismo valor de SOCIOS_API_KEY>

Sin la llave, o con una incorrecta, responde 401 y no se ejecuta
nada. La comparacion usa secrets.compare_digest (tiempo constante)
para que no se pueda adivinar la llave midiendo cuanto tarda la
respuesta.

Aparte, Node manda el correo del usuario del panel que hizo el
cambio en X-Modificado-Por, y queda guardado en la columna
ModificadoPor (auditoria: quien toco cada socio).
"""

import secrets
from urllib.parse import unquote

from fastapi import Depends, Header
from fastapi.security import APIKeyHeader

from .config import get_settings
from .errores import ErrorApi

_esquema_api_key = APIKeyHeader(name="X-API-Key", auto_error=False, description="Llave compartida con el backend de Node")


def exigir_api_key(llave: str | None = Depends(_esquema_api_key)) -> None:
    esperada = get_settings().api_key.encode("utf-8")
    recibida = (llave or "").encode("utf-8")
    if not llave or not secrets.compare_digest(recibida, esperada):
        raise ErrorApi(401, "API key invalida o ausente.")


def quien_modifica(x_modificado_por: str | None = Header(default=None)) -> str:
    """Correo (o nombre) de quien hace el cambio, para la columna ModificadoPor."""
    # Node lo manda codificado (encodeURIComponent) para que cualquier caracter viaje bien.
    limpio = " ".join(unquote(x_modificado_por or "").split())[:150]
    return limpio or "desconocido"
