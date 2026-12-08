/**
 * CAPA DE NEGOCIO - Pago con PayPal (flujo de redireccion)
 * ---------------------------------------------------------------
 * 1) iniciar():  el cliente pulsa "Pagar con PayPal". El servidor calcula el
 *    monto del pedido (nunca lo manda el navegador), lo convierte a dolares
 *    con el tipo de cambio de venta del BCCR (PayPal no acepta colones), crea
 *    la orden en PayPal y devuelve el enlace de PayPal al que se manda al cliente.
 * 2) El cliente paga en el sitio de PayPal. PayPal lo regresa a
 *    /api/pagos/paypal/retorno?ref=...  (o a /cancelado si se arrepiente).
 * 3) retorno(): se cobra (captura) la orden que PayPal ya aprobo. Si sale bien,
 *    se registra el pago en Pagos (metodo PayPal) y el pedido pasa a "Pagada".
 *
 * Seguridad:
 *  - "ref" es un codigo al azar de 32 caracteres guardado en la base; el
 *    servidor usa SU orden guardada, no lo que diga la direccion de regreso.
 *  - Un intento solo se cierra una vez; volver a abrir la direccion de regreso
 *    no cobra dos veces (ademas PayPal recibe un PayPal-Request-Id de idempotencia).
 *  - Un pedido solo se paga UNA vez (indice unico UQ_Pagos_PedidoAprobado).
 *  - Si PayPal falla o el cliente cancela, no se cambia nada del pedido.
 *
 * Variable de entorno opcional: APP_PUBLIC_URL (direccion publica del sitio,
 * default http://localhost:3000). PayPal regresa al cliente a esa direccion.
 */

const crypto = require('crypto');
const pedidosRepository = require('../data/pedidosRepository');
const pagosRepository = require('../data/pagosRepository');
const paypalRepository = require('../data/paypalRepository');
const paypalClient = require('../data/paypalClient');
const pagosService = require('./pagosService');
const tipoCambioService = require('./tipoCambioService');

const { PagoError } = pagosService;
const REFERENCIA_VALIDA = /^[a-f0-9]{32}$/;

function urlPublica() {
  return (process.env.APP_PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
}

function esReferenciaValida(ref) {
  return typeof ref === 'string' && REFERENCIA_VALIDA.test(ref);
}

/** Traduce un error de PayPal a un PagoError con mensaje para la persona. */
function aPagoError(error) {
  if (error instanceof paypalClient.PaypalError) {
    console.error(`[paypal] ${error.codigo || ''} ${error.message}`);
    if (error.codigo === 'INVALID_CLIENT') return new PagoError(502, 'La conexión con PayPal no está autorizada. Avisa al administrador.');
    return new PagoError(error.status >= 500 || error.status === 503 ? 503 : 502, 'No pudimos comunicarnos con PayPal. Intenta de nuevo en un momento.');
  }
  return error;
}

/**
 * datos: { codigo }  ->  { urlPayPal, referencia, montoColones, montoUsd, tipoCambio }
 */
async function iniciar(datos = {}) {
  if (!paypalClient.configurado()) {
    throw new PagoError(503, 'El pago con PayPal todavía no está disponible. Elige otro método de pago.');
  }

  const { pedido, monto, codigo } = await pagosService.cargarPedidoPagable(datos.codigo);

  const cambio = await tipoCambioService.obtener();
  const tipoCambio = Number(cambio.venta);
  const montoUsd = Math.round((monto / tipoCambio) * 100) / 100;
  if (!(tipoCambio > 0) || !(montoUsd >= 0.01)) {
    throw new PagoError(409, 'El monto de este pedido es demasiado pequeño para cobrarse con PayPal.');
  }

  const referencia = crypto.randomBytes(16).toString('hex');
  await paypalRepository.crear({
    referencia,
    pedidoId: pedido.PedidoID,
    montoColones: monto,
    montoUsd,
    tipoCambio,
    origenTipoCambio: cambio.origen,
  });

  try {
    const orden = await paypalClient.crearOrden({
      referencia,
      codigoPedido: codigo,
      montoUsd,
      descripcion: `Pedido ${codigo} - AutoStyle Detailing`,
      urlRetorno: `${urlPublica()}/api/pagos/paypal/retorno?ref=${referencia}`,
      urlCancelar: `${urlPublica()}/api/pagos/paypal/cancelado?ref=${referencia}`,
    });
    await paypalRepository.guardarOrden(referencia, orden.orderId);
    return { urlPayPal: orden.urlAprobacion, referencia, montoColones: monto, montoUsd, tipoCambio };
  } catch (error) {
    await paypalRepository.cerrar(referencia, 'Fallida', { mensajeError: error.message }).catch(() => {});
    throw aPagoError(error);
  }
}

const capturasEnCurso = new Map(); // ref -> promesa (si la persona abre dos veces la direccion de regreso, se cobra una sola vez)

async function cobrar(fila) {
  const ref = fila.Referencia.trim();

  if (await pagosRepository.existeAprobado(fila.PedidoID)) {
    await paypalRepository.cerrar(ref, 'Cancelada', { mensajeError: 'El pedido ya estaba pagado con otro método.' });
    return { resultado: 'error', ref };
  }

  let captura;
  try {
    captura = await paypalClient.capturarOrden(fila.OrderID, ref);
  } catch (error) {
    if (error.codigo === 'ORDER_ALREADY_CAPTURED') {
      captura = await paypalClient.consultarOrden(fila.OrderID); // ya se habia cobrado: se recupera el cobro
    } else if (error.codigo === 'ORDER_NOT_APPROVED') {
      await paypalRepository.cerrar(ref, 'Cancelada', { mensajeError: 'El cliente no aprobó el pago en PayPal.' });
      return { resultado: 'cancelado', ref };
    } else if (error.status === 422) {
      console.error(`[paypal] PayPal rechazó el cobro (${error.codigo}): ${error.message}`);
      await paypalRepository.cerrar(ref, 'Fallida', { mensajeError: error.message });
      return { resultado: 'rechazado', ref };
    } else {
      // PayPal no respondio o fallo: el intento sigue "Creada" y abrir de nuevo la direccion de regreso reintenta el cobro.
      console.error(`[paypal] No se pudo confirmar el cobro de ${ref}: ${error.message}`);
      return { resultado: 'pendiente', ref };
    }
  }

  if (captura.estadoCaptura !== 'COMPLETED') {
    // PayPal a veces deja el cobro "PENDING" mientras lo revisa.
    console.error(`[paypal] Cobro de ${ref} en estado ${captura.estadoCaptura}`);
    return { resultado: 'pendiente', ref };
  }
  if (captura.moneda !== 'USD' || Math.abs(captura.monto - Number(fila.MontoUsd)) > 0.005) {
    console.error(`[paypal] ALERTA: el cobro ${captura.captureId} no coincide con lo esperado (${captura.monto} ${captura.moneda} vs ${fila.MontoUsd} USD).`);
    await paypalRepository.cerrar(ref, 'Fallida', { captureId: captura.captureId, mensajeError: 'El monto cobrado no coincide con el esperado.' });
    return { resultado: 'error', ref };
  }

  try {
    await pagosRepository.crear({
      pedidoId: fila.PedidoID,
      metodo: 'PayPal',
      monto: Number(fila.MontoColones),
      estado: 'Aprobado',
      referencia: `PP-${captura.captureId}`.slice(0, 40),
      marca: null,
      ultimosDigitos: null,
      mensajeBanco: null,
    });
  } catch (error) {
    if (String(error.message || '').includes('UQ_Pagos_PedidoAprobado')) {
      console.error(`[paypal] ALERTA: el pedido ${fila.PedidoID} ya estaba pagado y PayPal cobró ${captura.captureId}; hay que reembolsarlo.`);
      await paypalRepository.cerrar(ref, 'Cancelada', { captureId: captura.captureId, mensajeError: 'Pedido ya pagado; cobro de PayPal por reembolsar.' });
      return { resultado: 'error', ref };
    }
    throw error;
  }

  await paypalRepository.cerrar(ref, 'Aprobada', { captureId: captura.captureId });

  try {
    const pedido = await pedidosRepository.obtenerPorId(fila.PedidoID);
    await pagosService.marcarPagado(pedido);
  } catch (error) {
    // El pago ya quedo registrado: el estado del pedido se corrige solo la proxima vez que se consulte (ver pagosService).
    console.error(`[paypal] Pago aprobado pero no se pudo marcar Pagada el pedido ${fila.PedidoID}:`, error.message);
  }

  return { resultado: 'ok', ref };
}

/** PayPal regreso al cliente despues de aprobar. Devuelve { resultado: 'ok'|'cancelado'|'rechazado'|'pendiente'|'error', ref }. */
async function retorno(refCruda) {
  if (!esReferenciaValida(refCruda)) return { resultado: 'error', ref: null };
  const ref = refCruda;

  if (capturasEnCurso.has(ref)) return capturasEnCurso.get(ref);

  const trabajo = (async () => {
    const fila = await paypalRepository.obtenerPorReferencia(ref);
    if (!fila) return { resultado: 'error', ref: null };
    if (fila.Estado === 'Aprobada') return { resultado: 'ok', ref };
    if (fila.Estado === 'Cancelada') return { resultado: 'cancelado', ref };
    if (fila.Estado === 'Fallida') return { resultado: 'rechazado', ref };
    if (!fila.OrderID) return { resultado: 'error', ref };
    return cobrar(fila);
  })()
    .catch((error) => {
      console.error('[paypal] Error al procesar el regreso de PayPal:', error.message);
      return { resultado: 'error', ref };
    })
    .finally(() => capturasEnCurso.delete(ref));

  capturasEnCurso.set(ref, trabajo);
  return trabajo;
}

/** El cliente se arrepintio en PayPal. */
async function cancelar(refCruda) {
  if (!esReferenciaValida(refCruda)) return { resultado: 'error', ref: null };
  await paypalRepository.cerrar(refCruda, 'Cancelada', { mensajeError: 'El cliente canceló el pago en PayPal.' });
  return { resultado: 'cancelado', ref: refCruda };
}

/** Lo que ve la pantalla al volver (comprobante o motivo). Solo con la referencia secreta. */
async function consultarEstado(refCruda) {
  if (!esReferenciaValida(refCruda)) throw new PagoError(404, 'No encontramos ese pago.');
  const fila = await paypalRepository.obtenerPorReferencia(refCruda);
  if (!fila) throw new PagoError(404, 'No encontramos ese pago.');

  return {
    estado: fila.Estado, // Creada | Aprobada | Cancelada | Fallida
    codigo: fila.CodigoSeguimiento,
    montoColones: Number(fila.MontoColones),
    montoUsd: Number(fila.MontoUsd),
    tipoCambio: Number(fila.TipoCambio),
    origenTipoCambio: fila.OrigenTipoCambio,
    referencia: fila.CaptureID ? `PP-${fila.CaptureID}` : null,
    fecha: fila.FechaActualizacion || fila.FechaCreacion,
  };
}

module.exports = { iniciar, retorno, cancelar, consultarEstado, esReferenciaValida };
