/**
 * CAPA DE DATOS - Repositorio de Pagos
 * ---------------------------------------------------------------
 * Un registro por cada intento de pago de un pedido (aprobado o
 * rechazado). Nunca se guarda el numero de tarjeta ni el CVV: solo los
 * ultimos 4 digitos y la referencia que dio el banco.
 */

const { getPool, sql } = require('../config/db');

async function crear({ pedidoId, metodo, monto, estado, referencia, marca, ultimosDigitos, mensajeBanco }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('PedidoID', sql.Int, pedidoId)
    .input('Metodo', sql.NVarChar(20), metodo)
    .input('Monto', sql.Decimal(10, 2), monto)
    .input('Estado', sql.NVarChar(15), estado)
    .input('Referencia', sql.NVarChar(40), referencia || null)
    .input('Marca', sql.NVarChar(20), marca || null)
    .input('UltimosDigitos', sql.Char(4), ultimosDigitos || null)
    .input('MensajeBanco', sql.NVarChar(200), mensajeBanco ? String(mensajeBanco).slice(0, 200) : null)
    .query(`
      DECLARE @Insertado TABLE (PagoID INT, Estado NVARCHAR(15), FechaPago DATETIME2);
      INSERT INTO Pagos (PedidoID, Metodo, Monto, Estado, Referencia, Marca, UltimosDigitos, MensajeBanco)
      OUTPUT INSERTED.PagoID, INSERTED.Estado, INSERTED.FechaPago INTO @Insertado
      VALUES (@PedidoID, @Metodo, @Monto, @Estado, @Referencia, @Marca, @UltimosDigitos, @MensajeBanco);
      SELECT * FROM @Insertado;
    `);
  return resultado.recordset[0];
}

async function existeAprobado(pedidoId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('PedidoID', sql.Int, pedidoId)
    .query("SELECT 1 AS Existe FROM Pagos WHERE PedidoID = @PedidoID AND Estado = 'Aprobado'");
  return resultado.recordset.length > 0;
}

module.exports = { crear, existeAprobado };
