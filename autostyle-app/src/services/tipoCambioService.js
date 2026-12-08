/**
 * CAPA DE LOGICA - Tipo de cambio del dolar (colon por dolar)
 * ---------------------------------------------------------------
 * Le pide el tipo de cambio al BCCR (src/data/bccrClient.js) y lo guarda
 * para no molestar al BCCR en cada visita al carrito:
 *   - se vuelve a consultar cada BCCR_CACHE_MINUTOS (default 180 = 3 horas);
 *   - si el BCCR falla, no se vuelve a intentar por 10 minutos;
 *   - cada valor bueno se guarda en cache/tipo_cambio.json.
 *
 * Que "origen" tiene lo que se le entrega al sitio:
 *   "bccr"        valor real que acaba de dar el BCCR (o lo dio hace poco)
 *   "guardado"    el BCCR no respondio: se usa el ultimo valor real guardado
 *   "referencia"  nunca se ha logrado consultar al BCCR (por ejemplo, todavia
 *                 no hay token): se usa un valor de EJEMPLO. No es el del dia.
 *
 * Asi el carrito nunca se rompe, y el sitio avisa cuando el dato no es fresco.
 *
 * Variables de entorno opcionales:
 *   BCCR_CACHE_MINUTOS     cada cuanto volver a consultar
 *   BCCR_REFERENCIA_COMPRA / BCCR_REFERENCIA_VENTA   valores de ejemplo (default 500 / 506)
 *   BCCR_CACHE_ARCHIVO     donde guardar el ultimo valor bueno
 */

const fs = require('fs');
const path = require('path');
const bccrClient = require('../data/bccrClient');

const ESPERA_TRAS_FALLO_MS = 10 * 60 * 1000;

let memoria = null; // { compra, venta, fecha, obtenidoEn }
let ultimoFallo = 0;
let enVuelo = null;

const ttlMs = () => (Number(process.env.BCCR_CACHE_MINUTOS) > 0 ? Number(process.env.BCCR_CACHE_MINUTOS) : 180) * 60 * 1000;
const archivoCache = () => process.env.BCCR_CACHE_ARCHIVO || path.join(__dirname, '..', '..', 'cache', 'tipo_cambio.json');

function leerArchivo() {
  try {
    const dato = JSON.parse(fs.readFileSync(archivoCache(), 'utf8'));
    if (Number(dato.compra) > 0 && Number(dato.venta) > 0 && dato.fecha) return dato;
  } catch (error) {
    /* sin archivo todavia: es normal */
  }
  return null;
}

function guardarArchivo(dato) {
  try {
    fs.mkdirSync(path.dirname(archivoCache()), { recursive: true });
    fs.writeFileSync(archivoCache(), JSON.stringify(dato));
  } catch (error) {
    console.error('[tipo-cambio] No se pudo guardar el valor en disco:', error.message);
  }
}

function publico(dato, origen) {
  return {
    compra: dato.compra,
    venta: dato.venta,
    fecha: dato.fecha, // YYYY-MM-DD
    origen,
    actualizado: dato.obtenidoEn ? new Date(dato.obtenidoEn).toISOString() : null,
  };
}

function respaldo() {
  const guardado = memoria || leerArchivo();
  if (guardado) return publico(guardado, 'guardado');

  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(new Date());
  return publico(
    {
      compra: Number(process.env.BCCR_REFERENCIA_COMPRA) || 500,
      venta: Number(process.env.BCCR_REFERENCIA_VENTA) || 506,
      fecha: hoy,
      obtenidoEn: null,
    },
    'referencia'
  );
}

async function consultar() {
  try {
    const dato = await bccrClient.obtener();
    memoria = { ...dato, obtenidoEn: Date.now() };
    ultimoFallo = 0;
    guardarArchivo(memoria);
    return publico(memoria, 'bccr');
  } catch (error) {
    ultimoFallo = Date.now();
    console.error(`[tipo-cambio] No se pudo consultar al BCCR: ${error.message}`);
    return respaldo();
  }
}

async function obtener() {
  const ahora = Date.now();
  if (memoria && ahora - memoria.obtenidoEn < ttlMs()) return publico(memoria, 'bccr');

  if (!bccrClient.configurado()) return respaldo(); // todavia no hay correo/token en el .env
  if (ultimoFallo && ahora - ultimoFallo < ESPERA_TRAS_FALLO_MS) return respaldo();

  if (!enVuelo) enVuelo = consultar().finally(() => (enVuelo = null)); // varias visitas a la vez = una sola consulta
  return enVuelo;
}

/** Solo para las pruebas. */
function reiniciar() {
  memoria = null;
  ultimoFallo = 0;
  enVuelo = null;
}

module.exports = { obtener, reiniciar };
