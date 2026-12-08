/**
 * CAPA DE NEGOCIO - Pasarela de pagos (tarjeta y SINPE Movil)
 * ---------------------------------------------------------------
 * El cliente paga su pedido cuando el servicio ya esta hecho
 * (Estado = "Servicio hecho"). Reglas importantes:
 *
 *  - El MONTO lo calcula el servidor sumando los items del pedido; nunca
 *    se confia en un monto que mande el navegador.
 *  - La tarjeta se procesa en el BANCO (API aparte, ver bancoClient.js).
 *    Aqui no se guarda el numero ni el CVV, solo la referencia del banco
 *    y los ultimos 4 digitos.
 *  - Si el banco aprueba, el pedido pasa a "Pagada". Si rechaza (fondos
 *    insuficientes, tarjeta rechazada...), el pedido sigue igual y el
 *    cliente puede intentar de nuevo con otro medio de pago.
 *  - Un pedido solo se puede pagar UNA vez (tambien lo garantiza un indice
 *    unico en la base de datos, ver sql/migracion_pagos.sql).
 */

const pedidosRepository = require('../data/pedidosRepository');
const pagosRepository = require('../data/pagosRepository');
const bancoClient = require('../data/bancoClient');
const pedidosService = require('./pedidosService');

const ESTADO_PAGABLE = 'Servicio hecho';
const METODO_BD = { tarjeta: 'Tarjeta', sinpe: 'SINPE Movil' };

class PagoError extends Error {
  constructor(status, mensaje, campos) {
    super(mensaje);
    this.status = status;
    this.campos = campos;
  }
}

// Evita que un doble clic mande dos cobros a la vez para el mismo pedido.
const pagosEnProceso = new Set();

function texto(valor, maximo = 40) {
  return String(valor === undefined || valor === null ? '' : valor).slice(0, maximo);
}

function ultimosCuatroDigitos(valor) {
  return texto(valor).replace(/\D/g, '').slice(-4);
}

async function marcarPagado(pedido) {
  await pedidosService.cambiarEstado(pedido.PedidoID, 'Pagada', `Pago en linea: ${pedido.NombreCliente}`.slice(0, 150));
}

// Busca el pedido por su codigo y comprueba que se pueda pagar; devuelve el monto real.
async function cargarPedidoPagable(codigoCrudo) {
  const codigo = texto(codigoCrudo, 20).trim().toUpperCase();
  if (!codigo) {
    throw new PagoError(400, 'Falta el código de seguimiento del pedido.', { codigo: 'El código del pedido es obligatorio.' });
  }

  const pedido = await pedidosRepository.obtenerPorCodigo(codigo);
  if (!pedido) throw new PagoError(404, 'No encontramos ninguna cotización con ese código.');

  if (pedido.Estado === 'Pagada') throw new PagoError(409, 'Este pedido ya fue pagado.');
  if (pedido.Estado === 'Cancelada') throw new PagoError(409, 'Este pedido está cancelado y no se puede pagar.');
  if (pedido.Estado !== ESTADO_PAGABLE) {
    throw new PagoError(
      409,
      `Todavía no se puede pagar: el pedido está en "${pedido.Estado}". Se paga cuando el servicio esté hecho.`
    );
  }

  // Raro, pero posible: el banco aprobo y se guardo el pago, pero fallo el cambio
  // de estado. Se termina de arreglar aqui y se avisa que ya estaba pagado.
  if (await pagosRepository.existeAprobado(pedido.PedidoID)) {
    await marcarPagado(pedido);
    throw new PagoError(409, 'Este pedido ya fue pagado.');
  }

  const items = await pedidosRepository.obtenerItems(pedido.PedidoID);
  const monto = Math.round(items.reduce((suma, item) => suma + Number(item.PrecioAplicado), 0) * 100) / 100;
  if (!(monto > 0)) throw new PagoError(409, 'Este pedido no tiene un monto por pagar.');

  return { pedido, monto, codigo };
}

/**
 * metodo: 'tarjeta' | 'sinpe'
 * datos:  tarjeta -> { codigo, numero, vencimiento, cvv }
 *         sinpe   -> { codigo, telefono }   (el telefono de quien paga)
 * Devuelve { aprobado: true, ... } o { aprobado: false, codigo, mensaje }.
 * Lanza PagoError si el pedido no se puede pagar o los datos estan mal.
 */
async function pagar(metodo, datos = {}) {
  if (!METODO_BD[metodo]) throw new PagoError(400, 'Método de pago no válido.');

  const codigoEntrada = texto(datos.codigo, 20).trim().toUpperCase();
  if (codigoEntrada && pagosEnProceso.has(codigoEntrada)) {
    throw new PagoError(409, 'Ya hay un pago en proceso para este pedido. Espera un momento.');
  }
  if (codigoEntrada) pagosEnProceso.add(codigoEntrada);

  try {
    const { pedido, monto, codigo } = await cargarPedidoPagable(datos.codigo);
    const descripcion = `Pedido ${codigo} - AutoStyle Detailing`;

    let respuestaBanco;
    try {
      respuestaBanco =
        metodo === 'tarjeta'
          ? await bancoClient.pagarConTarjeta({
              numero: texto(datos.numero),
              vencimiento: texto(datos.vencimiento, 10),
              cvv: texto(datos.cvv, 6),
              monto,
              descripcion,
            })
          : await bancoClient.pagarConSinpe({ telefono: texto(datos.telefono, 20), monto, descripcion });
    } catch (error) {
      if (error instanceof bancoClient.BancoError) throw new PagoError(error.status, error.message, error.campos);
      throw error;
    }

    const aprobado = respuestaBanco.aprobado === true;
    const ultimos4 = ultimosCuatroDigitos(metodo === 'tarjeta' ? datos.numero : datos.telefono);

    try {
      await pagosRepository.crear({
        pedidoId: pedido.PedidoID,
        metodo: METODO_BD[metodo],
        monto,
        estado: aprobado ? 'Aprobado' : 'Rechazado',
        referencia: respuestaBanco.referencia,
        marca: respuestaBanco.marca,
        ultimosDigitos: ultimos4 || null,
        mensajeBanco: aprobado ? null : respuestaBanco.mensaje,
      });
    } catch (error) {
      if (String(error.message || '').includes('UQ_Pagos_PedidoAprobado')) {
        throw new PagoError(409, 'Este pedido ya fue pagado.');
      }
      throw error;
    }

    if (!aprobado) {
      return { aprobado: false, codigo: respuestaBanco.codigo, mensaje: respuestaBanco.mensaje, referencia: respuestaBanco.referencia };
    }

    try {
      await marcarPagado(pedido);
    } catch (error) {
      // El pago ya quedo registrado y aprobado: el cambio de estado se reintenta
      // solo la proxima vez que se consulte/pague este pedido (ver cargarPedidoPagable).
      console.error(`[pagos] Pago aprobado pero no se pudo marcar Pagada el pedido ${codigo}:`, error.message);
    }

    return {
      aprobado: true,
      mensaje: 'Pago aprobado.',
      pago: {
        referencia: respuestaBanco.referencia,
        metodo: METODO_BD[metodo],
        monto,
        marca: respuestaBanco.marca || null,
        ultimos4,
        fecha: respuestaBanco.fecha,
      },
      pedido: { codigo, estado: 'Pagada' },
    };
  } finally {
    if (codigoEntrada) pagosEnProceso.delete(codigoEntrada);
  }
}

// cargarPedidoPagable y marcarPagado tambien las usa el pago con PayPal (paypalService.js).
module.exports = { PagoError, pagar, ESTADO_PAGABLE, cargarPedidoPagable, marcarPagado };
