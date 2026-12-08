/**
 * CAPA DE DATOS - Cliente de la API del TSE (simulado)
 * ---------------------------------------------------------------
 * AutoStyle no tiene los datos de las personas: se los pide al "TSE" por
 * HTTP (carpeta tse-simulado, puerto 4100), que los lee de SU propia base
 * de datos (TSE_Simulado). Este archivo es el unico lugar de Node que le
 * habla al TSE.
 *
 * Variables de entorno (opcionales; .env en local):
 *   TSE_API_URL  donde esta el TSE (default http://localhost:4100)
 *   TSE_API_KEY  la llave de AutoStyle ante el TSE (default: la de demostracion)
 *
 * Que devuelve consultar():
 *   - persona encontrada -> { nombre, primerApellido, segundoApellido, nombreCompleto, ... }
 *   - no existe          -> lanza TseError(404)
 *   - TSE apagado / lento / llave mala -> lanza TseError(503 / 502)
 */

const TIEMPO_LIMITE_MS = 8000;

class TseError extends Error {
  constructor(status, mensaje, campos) {
    super(mensaje);
    this.status = status;
    this.campos = campos;
  }
}

function urlBase() {
  return (process.env.TSE_API_URL || 'http://localhost:4100').replace(/\/+$/, '');
}

function llave() {
  return process.env.TSE_API_KEY || 'autostyle-tse-demo-2026';
}

async function consultar(tipo, identificacion) {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIEMPO_LIMITE_MS);

  let respuesta;
  try {
    respuesta = await fetch(`${urlBase()}/api/personas/consultar`, {
      method: 'POST',
      headers: { 'X-API-Key': llave(), 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ tipo, identificacion }),
      signal: control.signal,
    });
  } catch (error) {
    // Ojo: no se escribe la identificacion en la consola.
    console.error(`[tse] No se pudo llegar al TSE (${urlBase()}):`, error.message);
    throw new TseError(503, 'No pudimos comunicarnos con el TSE en este momento. Puedes escribir tu nombre manualmente.');
  } finally {
    clearTimeout(temporizador);
  }

  const datos = await respuesta.json().catch(() => null);

  if (respuesta.status === 200 && datos && datos.encontrada && datos.persona) {
    return datos.persona;
  }
  if (respuesta.status === 404) {
    throw new TseError(404, 'No encontramos esa identificación en el TSE. Revísala o escribe tu nombre manualmente.');
  }
  if (respuesta.status === 400 && datos) {
    // El TSE explica que esta mal en "campos" (ej. "La cédula debe tener 9 dígitos").
    const detalle = Object.values(datos.campos || {}).join(' ');
    throw new TseError(400, detalle || datos.mensaje || 'Identificación inválida.', datos.campos);
  }
  if (respuesta.status === 401) {
    console.error('[tse] El TSE rechazó la llave de AutoStyle: TSE_API_KEY no coincide en los dos lados.');
    throw new TseError(502, 'La conexión con el TSE no está autorizada. Escribe tu nombre manualmente y avisa al administrador.');
  }
  if (respuesta.status === 503) {
    throw new TseError(503, 'El TSE no puede consultar su base de datos ahora. Puedes escribir tu nombre manualmente.');
  }
  console.error(`[tse] Respuesta inesperada del TSE: HTTP ${respuesta.status}`);
  throw new TseError(502, 'El TSE respondió con un error. Puedes escribir tu nombre manualmente.');
}

module.exports = { TseError, consultar };
