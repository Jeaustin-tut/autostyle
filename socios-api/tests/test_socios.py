import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.schemas import TIPOS_SOCIO


def crear(cliente, datos, **cambios):
    return cliente.post("/api/socios", json={**datos, **cambios})


# ---------- acceso (API key) ----------

def test_sin_llave_responde_401(cliente):
    cliente.headers.pop("X-API-Key")
    r = cliente.get("/api/socios")
    assert r.status_code == 401
    assert r.json()["mensaje"] == "API key invalida o ausente."


def test_llave_incorrecta_responde_401(cliente):
    cliente.headers["X-API-Key"] = "otra-llave-cualquiera-123"
    assert cliente.get("/api/socios").status_code == 401
    assert crear_sin_llave(cliente).status_code == 401


def crear_sin_llave(cliente):
    return cliente.post("/api/socios", json={})


def test_salud_es_publica(cliente):
    cliente.headers.pop("X-API-Key")
    r = cliente.get("/salud")
    assert r.status_code == 200
    assert r.json()["servicio"] == "socios-api"


# ---------- crear ----------

def test_crear_normaliza_los_datos(cliente, socio_valido):
    r = crear(cliente, socio_valido)
    assert r.status_code == 201
    socio = r.json()
    assert socio["cedulaJuridica"] == "3101987654"  # sin guiones
    assert socio["correo"] == "alianzas@segurospuravida.example"  # minusculas
    assert socio["telefono"] == "22001122"
    assert socio["porcentaje"] == 10.0
    assert socio["estado"] == "Activo"
    assert socio["modificadoPor"] == "dueno@autostyle.test"
    assert socio["socioId"] >= 1


def test_campos_obligatorios(cliente):
    r = cliente.post("/api/socios", json={})
    assert r.status_code == 422
    campos = r.json()["campos"]
    for campo in ("nombre", "tipo", "cedulaJuridica", "correo", "telefono", "porcentaje"):
        assert campos[campo] == "Este campo es obligatorio."


def test_cuerpo_que_no_es_objeto(cliente):
    r = cliente.post("/api/socios", json=[1, 2])
    assert r.status_code == 422
    assert r.json()["mensaje"] == "Datos invalidos"


@pytest.mark.parametrize(
    "campo, valor",
    [
        ("nombre", "ab"),
        ("nombre", "   "),
        ("nombre", "x" * 101),
        ("nombre", 123),
        ("tipo", "Tienda de ropa"),
        ("tipo", None),
        ("cedulaJuridica", "2101456789"),  # no empieza con 3
        ("cedulaJuridica", "310145678"),  # 9 digitos
        ("cedulaJuridica", "31014567890"),  # 11 digitos
        ("cedulaJuridica", "3101abc789"),
        ("correo", "no-es-correo"),
        ("correo", "a@b"),
        ("correo", "a b@c.com"),
        ("correo", ".a@c.com"),
        ("correo", "a..b@c.com"),
        ("correo", "a@" + "x" * 150 + ".com"),
        ("telefono", "1234567"),
        ("telefono", "123456789"),
        ("telefono", "abcd1234"),
        ("porcentaje", -1),
        ("porcentaje", 100.01),
        ("porcentaje", 101),
        ("porcentaje", "abc"),
        ("porcentaje", 12.345),
        ("porcentaje", True),
        ("porcentaje", "NaN"),
        ("estado", "Suspendido"),
    ],
)
def test_valores_invalidos_se_rechazan(cliente, socio_valido, campo, valor):
    r = crear(cliente, socio_valido, **{campo: valor})
    assert r.status_code == 422, r.text
    assert campo in r.json()["campos"]


@pytest.mark.parametrize("tipo", TIPOS_SOCIO)
def test_los_cinco_tipos_son_validos(cliente, socio_valido, tipo):
    r = crear(cliente, socio_valido, tipo=tipo)
    assert r.status_code == 201


def test_telefono_con_prefijo_de_pais(cliente, socio_valido):
    assert crear(cliente, socio_valido, telefono="+506 2200 1122").json()["telefono"] == "22001122"


@pytest.mark.parametrize("valor", [0, 100, 12.5, "7,25", "33.33"])
def test_porcentajes_validos(cliente, socio_valido, valor):
    assert crear(cliente, socio_valido, porcentaje=valor).status_code == 201


def test_cedula_repetida_da_409(cliente, socio_valido):
    assert crear(cliente, socio_valido).status_code == 201
    r = crear(cliente, socio_valido, correo="otro@correo.example", cedulaJuridica="3101987654")
    assert r.status_code == 409
    assert list(r.json()["campos"]) == ["cedulaJuridica"]


def test_correo_repetido_da_409_sin_importar_mayusculas(cliente, socio_valido):
    assert crear(cliente, socio_valido).status_code == 201
    r = crear(cliente, socio_valido, cedulaJuridica="3101111111", correo="ALIANZAS@segurospuravida.example")
    assert r.status_code == 409
    assert list(r.json()["campos"]) == ["correo"]


# ---------- leer ----------

def test_listar_filtrar_y_buscar(cliente, socio_valido):
    crear(cliente, socio_valido)
    crear(cliente, socio_valido, nombre="Taller Los Hermanos", tipo="Taller aliado",
          cedulaJuridica="3102765432", correo="taller@x.example")
    assert len(cliente.get("/api/socios").json()) == 2
    assert [s["nombre"] for s in cliente.get("/api/socios?tipo=Taller aliado").json()] == ["Taller Los Hermanos"]
    assert len(cliente.get("/api/socios?buscar=pura").json()) == 1
    assert len(cliente.get("/api/socios?buscar=3102765432").json()) == 1
    assert cliente.get("/api/socios?buscar=%25").json() == []  # el % se trata como texto, no como comodin
    assert cliente.get("/api/socios?tipo=Nada").status_code == 422
    assert cliente.get("/api/socios?estado=Nada").status_code == 422


def test_ver_uno_y_404(cliente, socio_valido):
    nuevo = crear(cliente, socio_valido).json()
    assert cliente.get(f"/api/socios/{nuevo['socioId']}").json()["nombre"] == socio_valido["nombre"]
    r = cliente.get("/api/socios/9999")
    assert r.status_code == 404 and r.json()["mensaje"] == "Ese socio no existe."
    assert cliente.get("/api/socios/abc").status_code == 422
    assert cliente.get("/api/socios/0").status_code == 422


def test_tipos(cliente):
    assert cliente.get("/api/socios/tipos").json() == list(TIPOS_SOCIO)


# ---------- editar / estado / eliminar ----------

def test_editar(cliente, socio_valido):
    nuevo = crear(cliente, socio_valido).json()
    cliente.headers["X-Modificado-Por"] = "otro@autostyle.test"
    r = cliente.put(f"/api/socios/{nuevo['socioId']}", json={**socio_valido, "nombre": "Pura Vida Seguros", "porcentaje": 11.5})
    assert r.status_code == 200
    assert r.json()["nombre"] == "Pura Vida Seguros"
    assert r.json()["porcentaje"] == 11.5
    assert r.json()["modificadoPor"] == "otro@autostyle.test"
    assert r.json()["fechaModificacion"] is not None


def test_editar_conservando_sus_propios_unicos_no_choca(cliente, socio_valido):
    nuevo = crear(cliente, socio_valido).json()
    assert cliente.put(f"/api/socios/{nuevo['socioId']}", json=socio_valido).status_code == 200


def test_editar_con_datos_de_otro_socio_da_409(cliente, socio_valido):
    crear(cliente, socio_valido)
    otro = crear(cliente, socio_valido, cedulaJuridica="3109999999", correo="otro@x.example").json()
    r = cliente.put(f"/api/socios/{otro['socioId']}", json={**socio_valido, "estado": "Activo"})
    assert r.status_code == 409
    assert set(r.json()["campos"]) == {"cedulaJuridica", "correo"}


def test_editar_inexistente_404(cliente, socio_valido):
    assert cliente.put("/api/socios/999", json=socio_valido).status_code == 404


def test_cambiar_estado(cliente, socio_valido):
    nuevo = crear(cliente, socio_valido).json()
    r = cliente.patch(f"/api/socios/{nuevo['socioId']}/estado", json={"estado": "Inactivo"})
    assert r.status_code == 200 and r.json()["estado"] == "Inactivo"
    assert cliente.patch(f"/api/socios/{nuevo['socioId']}/estado", json={"estado": "Roto"}).status_code == 422
    assert cliente.patch("/api/socios/999/estado", json={"estado": "Activo"}).status_code == 404


def test_activo_no_se_puede_eliminar_pero_inactivo_si(cliente, socio_valido):
    nuevo = crear(cliente, socio_valido).json()
    url = f"/api/socios/{nuevo['socioId']}"
    r = cliente.delete(url)
    assert r.status_code == 409
    assert "Desactívalo" in r.json()["mensaje"]
    assert cliente.get(url).status_code == 200  # sigue ahi

    cliente.patch(f"{url}/estado", json={"estado": "Inactivo"})
    assert cliente.delete(url).status_code == 204
    assert cliente.get(url).status_code == 404
    assert cliente.delete(url).status_code == 404


def test_ruta_inexistente_usa_el_mismo_formato_de_error(cliente):
    r = cliente.get("/api/nada")
    assert r.status_code == 404 and "mensaje" in r.json()


def test_modificado_por_llega_codificado_desde_node(cliente, socio_valido):
    cliente.headers["X-Modificado-Por"] = "dueno%40autostyle.test"  # encodeURIComponent
    assert crear(cliente, socio_valido).json()["modificadoPor"] == "dueno@autostyle.test"


def test_eliminar_socio_con_historial_da_409(cliente, socio_valido, monkeypatch):
    nuevo = crear(cliente, socio_valido).json()
    url = f"/api/socios/{nuevo['socioId']}"
    cliente.patch(f"{url}/estado", json={"estado": "Inactivo"})

    def falla(self):
        raise IntegrityError("DELETE", {}, Exception("FK_SociosApiSolicitudes_Socio"))

    monkeypatch.setattr(Session, "commit", falla)  # simula la llave foranea de SQL Server
    r = cliente.delete(url)
    assert r.status_code == 409
    assert "Inactivo" in r.json()["mensaje"]
