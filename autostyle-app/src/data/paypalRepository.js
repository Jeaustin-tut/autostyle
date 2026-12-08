/**
 * CAPA DE DATOS - Repositorio de intentos de pago con PayPal (tabla PagosPayPal)
 * ---------------------------------------------------------------
 * No guarda datos personales del comprador de PayPal, solo los
 * identificadores de la orden y del cobro, y la conversion a dolares.
 */

const { getPool, sql } = require('../config/db');

async function crear({ referencia, pedidoId, montoColones, montoUsd, tipoCambio, origenTipoCambio }) {
  const pool = await getPool();
  await pool
    .request()
    .input('Referencia', sql.Char(32), referencia)
    .input('PedidoID', sql.Int, pedidoId)
    .input('MontoColones', sql.Decimal(10, 2), montoColones)
    .input('MontoUsd', sql.Decimal(10, 2), montoUsd)
    .input('TipoCambio', sql.Decimal(10, 2), tipoCambio)
    .input('Origen', sql.NVarChar(12), origenTipoCambio || null)
    .query(`
      INSERT INTO PagosPayPal (Referencia, PedidoID, MontoColones, MontoUsd, TipoCambio, OrigenTipoCambio)
      VALUES (@Referencia, @PedidoID, @MontoColones, @MontoUsd, @TipoCambio, @Origen)
    `);
}

async function obtenerPorReferencia(referencia) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Referencia', sql.Char(32), referencia)
    .query(`
      SELECT pp.PagoPayPalID, pp.Referencia, pp.PedidoID, pp.OrderID, pp.Estado, pp.MontoColones, pp.MontoUsd,
             pp.TipoCambio, pp.OrigenTipoCambio, pp.CaptureID, pp.MensajeError, pp.FechaCreacion, pp.FechaActualizacion,
             p.CodigoSeguimiento
      FROM PagosPayPal pp
      JOIN Pedidos p ON p.PedidoID = pp.PedidoID
      WHERE pp.Referencia = @Referencia
    `);
  return resultado.recordset[0] || null;
}

async function guardarOrden(referencia, orderId) {
  const pool = await getPool();
  await pool
    .request()
    .input('Referencia', sql.Char(32), referencia)
    .input('OrderID', sql.NVarChar(40), orderId)
    .query('UPDATE PagosPayPal SET OrderID = @OrderID, FechaActualizacion = SYSDATETIME() WHERE Referencia = @Referencia');
}

/** Cambia el estado solo si el intento todavia esta "Creada" (asi un intento ya cerrado no se pisa). Devuelve true si cambio. */
async function cerrar(referencia, estado, { captureId, mensajeError } = {}) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Referencia', sql.Char(32), referencia)
    .input('Estado', sql.NVarChar(15), estado)
    .input('CaptureID', sql.NVarChar(40), captureId || null)
    .input('Mensaje', sql.NVarChar(200), mensajeError ? String(mensajeError).slice(0, 200) : null)
    .query(`
      UPDATE PagosPayPal
      SET Estado = @Estado, CaptureID = COALESCE(@CaptureID, CaptureID), MensajeError = @Mensaje, FechaActualizacion = SYSDATETIME()
      WHERE Referencia = @Referencia AND Estado = N'Creada'
    `);
  return resultado.rowsAffected[0] > 0;
}

module.exports = { crear, obtenerPorReferencia, guardarOrden, cerrar };
