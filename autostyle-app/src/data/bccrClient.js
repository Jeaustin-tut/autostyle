/**
 * CAPA DE DATOS - Cliente de la API del BCCR (Banco Central de Costa Rica)
 * ---------------------------------------------------------------
 * Consulta el tipo de cambio del dolar con respecto al colon en la API
 * gratuita "SDDE" de Indicadores Economicos del BCCR:
 *     indicador 317 = tipo de cambio de COMPRA
 *     indicador 318 = tipo de cambio de VENTA
 * Este archivo es el unico lugar de Node que le habla al BCCR.
 *
 * (El servicio web viejo, wsindicadoreseconomicos.asmx, ya no responde: el BCCR
 *  paso a esta API nueva, que usa un token "Bearer" que se obtiene al
 *  registrarse en https://sdd.bccr.fi.cr/es/IndicadoresEconomicos/Inicio/ .)
 *
 * Peticion (GET, https):
 *   https://apim.bccr.fi.cr/SDDE/api/Bccr.GE.SDDE.Publico.Indicadores.API/
 *       indicadoresEconomicos/{codigo}/series?fechaInicio=yyyy/mm/dd&fechaFin=yyyy/mm/dd&idioma=ES
 *   Authorization: Bearer <token>
 *
 * Variables de entorno (.env):
 *   BCCR_TOKEN     tu token de acceso                           (obligatoria)
 *   BCCR_API_URL   base de la API (default https://apim.bccr.fi.cr/SDDE; sirve para pruebas)
 *
 * Solo se puede llamar desde el servidor (el token es secreto): por eso el sitio
 * le pregunta a /api/tipo-cambio y es Node quien le pregunta al BCCR.
 * Si algo sale mal lanza BccrError; nunca escribe el token en la consola.
 */

const TIEMPO_LIMITE_MS = 8000;
const URL_OFICIAL = 'https://apim.bccr.fi.cr/SDDE';
const RUTA = '/api/Bccr.GE.SDDE.Publico.Indicadores.API/indicadoresEconomicos';
const DIAS_HACIA_ATRAS = 7; // por si hoy no hay dato (feriado, fin de semana): se toma el mas reciente

class BccrError extends Error {
  constructor(mensaje, detalle) {
    super(mensaje);
    this.name = 'BccrError';
    this.detalle = detalle; // texto que devolvio el BCCR (para diagnostico; nunca lleva el token)
  }
}

function configurado() {
  return Boolean(process.env.BCCR_TOKEN);
}

/** yyyy/mm/dd en hora de Costa Rica (formato que pide el BCCR). */
function fechaBccr(fecha) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Costa_Rica',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(fecha)
    .replace(/-/g, '/');
}

async function pedirTexto(codigo, desde, hasta) {
  const base = (process.env.BCCR_API_URL || URL_OFICIAL).replace(/\/+$/, '');
  const parametros = new URLSearchParams({ fechaInicio: fechaBccr(desde), fechaFin: fechaBccr(hasta), idioma: 'ES' });

  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIEMPO_LIMITE_MS);
  let respuesta;
  try {
    respuesta = await fetch(`${base}${RUTA}/${Number(codigo)}/series?${parametros}`, {
      signal: control.signal,
      headers: {
        Authorization: `Bearer ${process.env.BCCR_TOKEN || ''}`,
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; AutoStyleDetailing/1.0)',
      },
    });
  } catch (error) {
    throw new BccrError(`No se pudo llegar al BCCR (${error.cause?.code || error.name}).`);
  } finally {
    clearTimeout(temporizador);
  }

  const texto = await respuesta.text().catch(() => '');
  if (respuesta.status === 401 || respuesta.status === 403) {
    throw new BccrError(`El BCCR rechazó el token (HTTP ${respuesta.status}). Revisa BCCR_TOKEN en el .env; puede estar mal copiado o vencido.`, texto.slice(0, 300));
  }
  if (!respuesta.ok) throw new BccrError(`El BCCR respondió HTTP ${respuesta.status}.`, texto.slice(0, 300));
  return texto;
}

function normalizarFecha(texto) {
  const valor = String(texto ?? '').trim();
  let m = valor.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = valor.match(/^(\d{2})\/(\d{2})\/(\d{4})/); // dd/mm/yyyy
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

function normalizarNumero(valor) {
  if (typeof valor === 'number') return valor;
  const texto = String(valor ?? '').trim();
  return Number.parseFloat(texto.includes('.') ? texto : texto.replace(',', '.'));
}

/**
 * Saca las parejas fecha/valor del JSON del BCCR. Busca en cualquier parte de la
 * respuesta objetos con "fecha" y "valorDatoPorPeriodo" (o "valor"), asi que no
 * depende de como esten anidados. Devuelve [{ fecha: 'YYYY-MM-DD', valor: 511.27 }, ...].
 */
function extraerSerie(texto) {
  let datos;
  try {
    datos = JSON.parse(String(texto || ''));
  } catch (error) {
    return [];
  }

  const serie = [];
  const recorrer = (nodo, profundidad) => {
    if (!nodo || typeof nodo !== 'object' || profundidad > 8) return;
    if (Array.isArray(nodo)) return nodo.forEach((x) => recorrer(x, profundidad + 1));

    const crudo = nodo.valorDatoPorPeriodo ?? nodo.valorDato ?? nodo.valor;
    if ('fecha' in nodo && crudo !== undefined && crudo !== null) {
      const fecha = normalizarFecha(nodo.fecha);
      const valor = normalizarNumero(crudo);
      if (fecha && Number.isFinite(valor) && valor > 0) serie.push({ fecha, valor });
      return;
    }
    Object.values(nodo).forEach((x) => recorrer(x, profundidad + 1));
  };
  recorrer(datos, 0);
  return serie;
}

function masReciente(serie) {
  return serie.reduce((mejor, dato) => (!mejor || dato.fecha > mejor.fecha ? dato : mejor), null);
}

/** Devuelve { compra, venta, fecha } con el dato mas reciente, o lanza BccrError. */
async function obtener() {
  if (!configurado()) throw new BccrError('Falta BCCR_TOKEN en el .env.');

  const hasta = new Date();
  const desde = new Date(hasta.getTime() - DIAS_HACIA_ATRAS * 24 * 60 * 60 * 1000);

  const [textoCompra, textoVenta] = await Promise.all([pedirTexto(317, desde, hasta), pedirTexto(318, desde, hasta)]);
  const compra = masReciente(extraerSerie(textoCompra));
  const venta = masReciente(extraerSerie(textoVenta));

  if (!compra || !venta) {
    throw new BccrError('El BCCR respondió pero no encontré el tipo de cambio en la respuesta (corre scripts/probar_bccr.js para verla).');
  }
  return { compra: compra.valor, venta: venta.valor, fecha: venta.fecha };
}

module.exports = { BccrError, configurado, obtener, pedirTexto, extraerSerie, fechaBccr };
