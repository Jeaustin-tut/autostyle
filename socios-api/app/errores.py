"""
ERRORES - un solo formato de respuesta para todo
---------------------------------------------------------------

"""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


class ErrorApi(Exception):
    def __init__(self, status: int, mensaje: str, campos: dict[str, str] | None = None):
        super().__init__(mensaje)
        self.status = status
        self.mensaje = mensaje
        self.campos = campos


def _respuesta(status: int, mensaje: str, campos: dict[str, str] | None = None) -> JSONResponse:
    cuerpo: dict = {"mensaje": mensaje}
    if campos:
        cuerpo["campos"] = campos
    return JSONResponse(status_code=status, content=cuerpo)


def _campo_de(error: dict) -> str:
    ubicacion = [str(p) for p in error.get("loc", ()) if p != "body"]
    return ubicacion[-1] if ubicacion else "cuerpo"


def _mensaje_de(error: dict) -> str:
    if error.get("type") == "missing":
        return "Este campo es obligatorio."
    if error.get("type") == "value_error":
        # Mensaje escrito en schemas.py: pydantic le antepone "Value error, ".
        texto = str(error.get("msg", ""))
        return texto.removeprefix("Value error, ")
    if error.get("type") in ("model_attributes_type", "dict_type", "model_type"):
        return "El cuerpo debe ser un objeto JSON."
    if error.get("type") == "json_invalid":
        return "El cuerpo no es un JSON válido."
    return "Valor no válido."


def registrar_manejadores(app: FastAPI) -> None:
    @app.exception_handler(ErrorApi)
    async def _error_api(_: Request, exc: ErrorApi):
        return _respuesta(exc.status, exc.mensaje, exc.campos)

    @app.exception_handler(RequestValidationError)
    async def _validacion(_: Request, exc: RequestValidationError):
        campos: dict[str, str] = {}
        for error in exc.errors():
            campos.setdefault(_campo_de(error), _mensaje_de(error))
        return _respuesta(422, "Datos invalidos", campos)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException):
        return _respuesta(exc.status_code, str(exc.detail))
