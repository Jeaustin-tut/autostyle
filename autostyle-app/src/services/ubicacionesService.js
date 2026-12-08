

const ubicacionesRepository = require('../data/ubicacionesRepository');
const ValidationError = require('./ValidationError');

const VIDA_CACHE_MS = 6 * 60 * 60 * 1000; // 6 horas
const cache = new Map(); // llave -> { valor, expira }

async function conCache(llave, cargar) {
  const guardado = cache.get(llave);
  if (guardado && guardado.expira > Date.now()) return guardado.valor;
  const valor = await cargar();
  cache.set(llave, { valor, expira: Date.now() + VIDA_CACHE_MS });
  return valor;
}

function entero(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function listarPaises() {
  return conCache('paises', () => ubicacionesRepository.obtenerPaises());
}

async function obtenerPais(paisId) {
  return conCache(`pais:${paisId}`, () => ubicacionesRepository.obtenerPaisPorId(paisId));
}

// Nivel 1 de un pais. Devuelve { pais, items } para que el navegador
// reciba, en la MISMA respuesta, como se llama cada nivel en ese pais.
async function listarNivel1(paisId) {
  const id = entero(paisId);
  if (!id) throw new ValidationError({ pais: 'El pais no es valido.' });
  const pais = await obtenerPais(id);
  if (!pais) throw new ValidationError({ pais: 'Ese pais no existe.' });
  const items = await conCache(`n1:${id}`, () => ubicacionesRepository.obtenerNivel1PorPais(id));
  return { pais, items };
}

async function listarHijos(padreId) {
  const id = entero(padreId);
  if (!id) throw new ValidationError({ ubicacion: 'La ubicacion no es valida.' });
  return conCache(`hijos:${id}`, () => ubicacionesRepository.obtenerHijos(id));
}

async function obtenerUbicacion(id) {
  return conCache(`u:${id}`, () => ubicacionesRepository.obtenerPorId(id));
}

/**
 * Valida la seleccion del checkout y devuelve los IDs ya normalizados.
 *  - pais, nivel 1 y nivel 2 son obligatorios.
 *  - nivel 3 es obligatorio SOLO si el nivel 2 elegido tiene hijos en la
 *    base (en Nicaragua, por ejemplo, solo Managua los tiene); si no
 *    tiene, no se acepta un nivel 3.
 *  - cada nivel tiene que ser hijo directo del anterior y del mismo pais.
 */
async function validarSeleccion(datos) {
  const entrada = datos || {};
  const campos = {};

  const paisId = entero(entrada.paisId);
  const nivel1Id = entero(entrada.nivel1Id);
  const nivel2Id = entero(entrada.nivel2Id);
  const nivel3Id = entero(entrada.nivel3Id);

  const pais = paisId ? await obtenerPais(paisId) : null;
  if (!pais) {
    throw new ValidationError({ ubicacion: 'Falta elegir: País.' });
  }

  const n1 = nivel1Id ? await obtenerUbicacion(nivel1Id) : null;
  if (!n1) {
    campos.ubicacion = `Falta elegir: ${pais.EtiquetaNivel1}.`;
  } else if (n1.Nivel !== 1 || n1.PaisID !== pais.PaisID) {
    campos.ubicacion = `${pais.EtiquetaNivel1} no valido para ${pais.Nombre}.`;
  }

  let n2 = null;
  if (!campos.ubicacion) {
    n2 = nivel2Id ? await obtenerUbicacion(nivel2Id) : null;
    if (!n2) {
      campos.ubicacion = `Falta elegir: ${pais.EtiquetaNivel2}.`;
    } else if (n2.Nivel !== 2 || n2.PadreID !== n1.UbicacionID) {
      campos.ubicacion = `${pais.EtiquetaNivel2} no valido para ${n1.Nombre}.`;
    }
  }

  let n3 = null;
  if (!campos.ubicacion) {
    const hijos = await listarHijos(n2.UbicacionID);
    if (hijos.length > 0) {
      n3 = nivel3Id ? await obtenerUbicacion(nivel3Id) : null;
      if (!n3) {
        campos.ubicacion = `Falta elegir: ${pais.EtiquetaNivel3}.`;
      } else if (n3.Nivel !== 3 || n3.PadreID !== n2.UbicacionID) {
        campos.ubicacion = `${pais.EtiquetaNivel3} no valido para ${n2.Nombre}.`;
      }
    } else if (nivel3Id) {
      campos.ubicacion = `${n2.Nombre} no tiene ${pais.EtiquetaNivel3.toLowerCase()} para elegir.`;
    }
  }

  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  return {
    paisId: pais.PaisID,
    nivel1Id: n1.UbicacionID,
    nivel2Id: n2.UbicacionID,
    nivel3Id: n3 ? n3.UbicacionID : null,
  };
}

module.exports = {
  listarPaises,
  listarNivel1,
  listarHijos,
  validarSeleccion,
};
