/**
 * CAPA DE DATOS - Cliente de la API de PayPal (REST, Orders v2)
 * ---------------------------------------------------------------
 * Este archivo es el unico lugar de Node que le habla a PayPal. El flujo es
 * el de "redireccion":
 *   1) crearOrden()    -> PayPal crea la orden y da un enlace (payer-action) al que
 *                         se manda al cliente para que pague en el sitio de PayPal.
 *   2) El cliente paga/aprueba en PayPal y PayPal lo regresa a return_url.
 *   3) capturarOrden() -> AutoStyle le dice a PayPal "cobra esa orden ya aprobada".
 *
 * Variables de entorno (.env):
 *   PAYPAL_CLIENT_ID       Client ID de tu app de PayPal   (obligatoria)
 *   PAYPAL_CLIENT_SECRET   Secret de tu app                (obligatoria)
 *   PAYPAL_ENV             "sandbox" (pruebas, default) o "live" (dinero real)
 *   PAYPAL_API_URL         direccion de la API (solo para pruebas; por defecto la oficial)
 *
 * El Secret y el token de acceso NUNCA se escriben en la consola.
 * PayPal no acepta colones: los montos llegan aqui ya en dolares (USD).
 */

const TIEMPO_LIMITE_MS = 15000;

class PaypalError extends Error {
  constructor(status, mensaje, codigo) {
    super(mensaje);
    this.name = 'PaypalError';
    this.status = status;
    this.codigo = codigo; // por ejemplo ORDER_ALREADY_CAPTURED, INSTRUMENT_DECLINED
  }
}

function configurado() {
  return Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET);
}

function urlBase() {
  if (process.env.PAYPAL_API_URL) return process.env.PAYPAL_API_URL.replace(/\/+$/, '');
  return process.env.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

let tokenEnMemoria = null; // { valor, venceEn }

async function pedir(ruta, { metodo = 'GET', encabezados = {}, cuerpo } = {}) {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIEMPO_LIMITE_MS);
  let respuesta;
  try {
    respuesta = await fetch(`${urlBase()}${ruta}`, { method: metodo, headers: encabezados, body: cuerpo, signal: control.signal });
  } catch (error) {
    throw new PaypalError(503, `No se pudo llegar a PayPal (${error.cause?.code || error.name}).`);
  } finally {
    clearTimeout(temporizador);
  }
  const datos = await respuesta.json().catch(() => null);
  return { estado: respuesta.status, datos };
}

/** Resume el error de PayPal en un mensaje corto (sin datos sensibles). */
function errorDe({ estado, datos }) {
  const detalle = Array.isArray(datos?.details) ? datos.details[0] : null;
  const codigo = detalle?.issue || datos?.name || datos?.error;
  const mensaje = detalle?.description || datos?.message || datos?.error_description || `PayPal respondió HTTP ${estado}.`;
  return new PaypalError(estado, String(mensaje).slice(0, 200), codigo);
}

async function obtenerToken() {
  if (!configurado()) throw new PaypalError(503, 'PayPal no está configurado (faltan PAYPAL_CLIENT_ID y PAYPAL_CLIENT_SECRET en el .env).');
  const credenciales = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString('base64');
  // El token en memoria solo vale para las credenciales y la direccion con que se pidio.
  const huella = `${urlBase()}|${credenciales}`;
  if (tokenEnMemoria && tokenEnMemoria.huella === huella && Date.now() < tokenEnMemoria.venceEn) return tokenEnMemoria.valor;

  const resultado = await pedir('/v1/oauth2/token', {
    metodo: 'POST',
    encabezados: { Authorization: `Basic ${credenciales}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    cuerpo: 'grant_type=client_credentials',
  });

  if (resultado.estado === 401) {
    throw new PaypalError(502, 'PayPal rechazó las credenciales: revisa PAYPAL_CLIENT_ID y PAYPAL_CLIENT_SECRET (y que sean del mismo modo: sandbox o live).', 'INVALID_CLIENT');
  }
  if (resultado.estado !== 200 || !resultado.datos?.access_token) throw errorDe(resultado);

  const segundos = Number(resultado.datos.expires_in) || 300;
  tokenEnMemoria = { valor: resultado.datos.access_token, huella, venceEn: Date.now() + Math.max(segundos - 60, 30) * 1000 };
  return tokenEnMemoria.valor;
}

async function conToken(ruta, opciones) {
  const token = await obtenerToken();
  const encabezados = { Authorization: `Bearer ${token}`, Accept: 'application/json', ...opciones.encabezados };
  let resultado = await pedir(ruta, { ...opciones, encabezados });
  if (resultado.estado === 401) {
    tokenEnMemoria = null; // el token pudo vencer: se pide uno nuevo y se reintenta una vez
    encabezados.Authorization = `Bearer ${await obtenerToken()}`;
    resultado = await pedir(ruta, { ...opciones, encabezados });
  }
  return resultado;
}

/**
 * Crea la orden. Devuelve { orderId, urlAprobacion }.
 *   referencia   codigo unico de este intento (sirve de idempotencia: reintentar no duplica la orden)
 *   montoUsd     numero con 2 decimales
 */
async function crearOrden({ referencia, codigoPedido, montoUsd, descripcion, urlRetorno, urlCancelar }) {
  const resultado = await conToken('/v2/checkout/orders', {
    metodo: 'POST',
    encabezados: { 'Content-Type': 'application/json', 'PayPal-Request-Id': referencia, Prefer: 'return=representation' },
    cuerpo: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: codigoPedido,
          custom_id: referencia,
          description: String(descripcion || '').slice(0, 120),
          amount: { currency_code: 'USD', value: Number(montoUsd).toFixed(2) },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: 'AutoStyle Detailing',
            user_action: 'PAY_NOW',
            shipping_preference: 'NO_SHIPPING',
            return_url: urlRetorno,
            cancel_url: urlCancelar,
          },
        },
      },
    }),
  });

  if (![200, 201].includes(resultado.estado) || !resultado.datos?.id) throw errorDe(resultado);

  const enlaces = resultado.datos.links || [];
  const aprobacion = enlaces.find((e) => e.rel === 'payer-action') || enlaces.find((e) => e.rel === 'approve');
  if (!aprobacion?.href) throw new PaypalError(502, 'PayPal no devolvió el enlace para pagar.');
  return { orderId: resultado.datos.id, urlAprobacion: aprobacion.href };
}

function resumirCaptura(datos) {
  const captura = datos?.purchase_units?.[0]?.payments?.captures?.[0] || null;
  return {
    estadoOrden: datos?.status,
    captureId: captura?.id || null,
    estadoCaptura: captura?.status || null,
    monto: captura ? Number(captura.amount?.value) : null,
    moneda: captura?.amount?.currency_code || null,
  };
}

/** Cobra una orden que el cliente ya aprobo en PayPal. Devuelve { estadoOrden, captureId, estadoCaptura, monto, moneda }. */
async function capturarOrden(orderId, referencia) {
  const resultado = await conToken(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
    metodo: 'POST',
    encabezados: { 'Content-Type': 'application/json', 'PayPal-Request-Id': `${referencia}-cobro`, Prefer: 'return=representation' },
    cuerpo: '{}',
  });
  if (![200, 201].includes(resultado.estado)) throw errorDe(resultado);
  return resumirCaptura(resultado.datos);
}

/** Consulta una orden (sirve para recuperar el cobro si PayPal dice que ya estaba capturada). */
async function consultarOrden(orderId) {
  const resultado = await conToken(`/v2/checkout/orders/${encodeURIComponent(orderId)}`, { metodo: 'GET', encabezados: {} });
  if (resultado.estado !== 200) throw errorDe(resultado);
  return resumirCaptura(resultado.datos);
}

module.exports = { PaypalError, configurado, crearOrden, capturarOrden, consultarOrden };
