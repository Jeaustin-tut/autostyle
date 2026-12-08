"""
MODELO - tabla SociosComerciales
---------------------------------------------------------------

"""

from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, Numeric, String, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from .schemas import ESTADOS, TIPOS_SOCIO


def _lista_sql(valores: tuple[str, ...]) -> str:
    return ", ".join("'" + v.replace("'", "''") + "'" for v in valores)


def ahora_utc() -> datetime:
    """Hora UTC sin zona (como la guarda DATETIME2 en SQL Server)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class Socio(Base):
    __tablename__ = "SociosComerciales"
    __table_args__ = (
        UniqueConstraint("CedulaJuridica", name="UQ_Socios_Cedula"),
        UniqueConstraint("Correo", name="UQ_Socios_Correo"),
        CheckConstraint(f"Tipo IN ({_lista_sql(TIPOS_SOCIO)})", name="CK_Socios_Tipo"),
        CheckConstraint("Porcentaje >= 0 AND Porcentaje <= 100", name="CK_Socios_Porcentaje"),
        CheckConstraint(f"Estado IN ({_lista_sql(ESTADOS)})", name="CK_Socios_Estado"),
    )

    socio_id: Mapped[int] = mapped_column("SocioID", primary_key=True, autoincrement=True)
    nombre: Mapped[str] = mapped_column("Nombre", String(100))
    tipo: Mapped[str] = mapped_column("Tipo", String(40))
    cedula_juridica: Mapped[str] = mapped_column("CedulaJuridica", String(10))
    correo: Mapped[str] = mapped_column("Correo", String(150))
    telefono: Mapped[str] = mapped_column("Telefono", String(8))
    porcentaje: Mapped[Decimal] = mapped_column("Porcentaje", Numeric(5, 2), default=Decimal("0"))
    estado: Mapped[str] = mapped_column("Estado", String(10), default="Activo")
    fecha_creacion: Mapped[datetime] = mapped_column("FechaCreacion", DateTime, default=ahora_utc)
    fecha_modificacion: Mapped[datetime | None] = mapped_column("FechaModificacion", DateTime, nullable=True)
    modificado_por: Mapped[str | None] = mapped_column("ModificadoPor", String(150), nullable=True)
