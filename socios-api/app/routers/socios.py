"""
ENDPOINTS - /api/socios
---------------------------------------------------------------

"""
import logging
from fastapi import APIRouter, Depends, Path, Query
from fastapi.responses import Response
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..errores import ErrorApi
from ..models import Socio, ahora_utc
from ..schemas import ESTADOS, TIPOS_SOCIO, EstadoEntrada, SocioEntrada, SocioSalida
from ..security import exigir_api_key, quien_modifica

registro = logging.getLogger("socios")

router = APIRouter(prefix="/api/socios", tags=["Socios comerciales"], dependencies=[Depends(exigir_api_key)])

IdSocio = Path(ge=1, le=2_147_483_647, description="ID del socio")


def _a_salida(socio: Socio) -> SocioSalida:
    return SocioSalida(
        socioId=socio.socio_id,
        nombre=socio.nombre,
        tipo=socio.tipo,
        cedulaJuridica=socio.cedula_juridica,
        correo=socio.correo,
        telefono=socio.telefono,
        porcentaje=float(socio.porcentaje),
        estado=socio.estado,
        fechaCreacion=socio.fecha_creacion,
        fechaModificacion=socio.fecha_modificacion,
        modificadoPor=socio.modificado_por,
    )


def _obtener_o_404(db: Session, socio_id: int) -> Socio:
    socio = db.get(Socio, socio_id)
    if socio is None:
        raise ErrorApi(404, "Ese socio no existe.")
    return socio


def _validar_unicos(db: Session, cedula: str, correo: str, excluir_id: int | None = None) -> None:
    """Falla con 409 si la cedula o el correo ya los tiene OTRO socio."""
    campos: dict[str, str] = {}
    for columna, valor, campo, texto in (
        (Socio.cedula_juridica, cedula, "cedulaJuridica", "Ya existe un socio con esa cédula jurídica."),
        (Socio.correo, correo, "correo", "Ya existe un socio con ese correo."),
    ):
        consulta = select(Socio.socio_id).where(columna == valor)
        if excluir_id is not None:
            consulta = consulta.where(Socio.socio_id != excluir_id)
        if db.scalar(consulta) is not None:
            campos[campo] = texto
    if campos:
        raise ErrorApi(409, "Ese socio ya está registrado.", campos)


def _guardar(db: Session) -> None:
    """commit() que convierte un choque de unicos de ultimo momento (dos
    peticiones a la vez) en el mismo 409 de siempre, en vez de un 500."""
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ErrorApi(
            409,
            "Ese socio ya está registrado.",
            {"cedulaJuridica": "La cédula o el correo ya los usa otro socio."},
        ) from None


@router.get("/tipos", summary="Tipos de socio permitidos")
def listar_tipos() -> list[str]:
    return list(TIPOS_SOCIO)


@router.get("", summary="Listar socios")
def listar(
    tipo: str | None = Query(default=None),
    estado: str | None = Query(default=None),
    buscar: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
) -> list[SocioSalida]:
    if tipo is not None and tipo not in TIPOS_SOCIO:
        raise ErrorApi(422, "Datos invalidos", {"tipo": "Tipo no válido."})
    if estado is not None and estado not in ESTADOS:
        raise ErrorApi(422, "Datos invalidos", {"estado": "El estado debe ser 'Activo' o 'Inactivo'."})

    consulta = select(Socio).order_by(Socio.nombre)
    if tipo:
        consulta = consulta.where(Socio.tipo == tipo)
    if estado:
        consulta = consulta.where(Socio.estado == estado)
    if buscar and buscar.strip():
        texto = buscar.strip()
        consulta = consulta.where(
            or_(
                Socio.nombre.contains(texto, autoescape=True),
                Socio.correo.contains(texto, autoescape=True),
                Socio.cedula_juridica.contains(texto, autoescape=True),
            )
        )
    return [_a_salida(s) for s in db.scalars(consulta)]


@router.get("/{socio_id}", summary="Ver un socio")
def obtener(socio_id: int = IdSocio, db: Session = Depends(get_db)) -> SocioSalida:
    return _a_salida(_obtener_o_404(db, socio_id))


@router.post("", status_code=201, summary="Crear un socio")
def crear(datos: SocioEntrada, db: Session = Depends(get_db), por: str = Depends(quien_modifica)) -> SocioSalida:
    _validar_unicos(db, datos.cedulaJuridica, datos.correo)
    socio = Socio(
        nombre=datos.nombre,
        tipo=datos.tipo,
        cedula_juridica=datos.cedulaJuridica,
        correo=datos.correo,
        telefono=datos.telefono,
        porcentaje=datos.porcentaje,
        estado=datos.estado,
        fecha_creacion=ahora_utc(),
        modificado_por=por,
    )
    db.add(socio)
    _guardar(db)
    registro.info("socio creado id=%s por=%s", socio.socio_id, por)
    return _a_salida(socio)


@router.put("/{socio_id}", summary="Editar un socio")
def editar(
    datos: SocioEntrada,
    socio_id: int = IdSocio,
    db: Session = Depends(get_db),
    por: str = Depends(quien_modifica),
) -> SocioSalida:
    socio = _obtener_o_404(db, socio_id)
    _validar_unicos(db, datos.cedulaJuridica, datos.correo, excluir_id=socio_id)
    socio.nombre = datos.nombre
    socio.tipo = datos.tipo
    socio.cedula_juridica = datos.cedulaJuridica
    socio.correo = datos.correo
    socio.telefono = datos.telefono
    socio.porcentaje = datos.porcentaje
    socio.estado = datos.estado
    socio.fecha_modificacion = ahora_utc()
    socio.modificado_por = por
    _guardar(db)
    registro.info("socio editado id=%s por=%s", socio_id, por)
    return _a_salida(socio)


@router.patch("/{socio_id}/estado", summary="Activar o desactivar un socio")
def cambiar_estado(
    datos: EstadoEntrada,
    socio_id: int = IdSocio,
    db: Session = Depends(get_db),
    por: str = Depends(quien_modifica),
) -> SocioSalida:
    socio = _obtener_o_404(db, socio_id)
    socio.estado = datos.estado
    socio.fecha_modificacion = ahora_utc()
    socio.modificado_por = por
    _guardar(db)
    registro.info("socio id=%s ahora %s por=%s", socio_id, datos.estado, por)
    return _a_salida(socio)


@router.delete("/{socio_id}", status_code=204, summary="Eliminar un socio (solo si esta Inactivo)")
def eliminar(socio_id: int = IdSocio, db: Session = Depends(get_db), por: str = Depends(quien_modifica)) -> Response:
    socio = _obtener_o_404(db, socio_id)
    if socio.estado == "Activo":
        raise ErrorApi(409, "Un socio activo no se puede eliminar. Desactívalo primero.")
    db.delete(socio)
    try:
        db.commit()
    except IntegrityError:
        # El socio ya uso la API para socios (tiene cotizaciones registradas): se conserva
        # el historial, asi que solo se puede dejar Inactivo.
        db.rollback()
        raise ErrorApi(
            409,
            "Este socio ya tiene solicitudes registradas y no se puede eliminar. Déjalo Inactivo.",
        ) from None
    registro.info("socio eliminado id=%s por=%s", socio_id, por)
    return Response(status_code=204)
