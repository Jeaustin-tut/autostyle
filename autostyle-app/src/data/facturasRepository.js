/**
 * CAPA DE DATOS - Repositorio de Facturas (H#20)
 */

const { getPool, sql } = require('../config/db');

async function obtenerTodas() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT f.FacturaID, f.CitaID, f.FechaEmision, f.Subtotal, f.Impuesto, f.Total,
           f.MetodoPago, f.EstadoPago,
           cl.Nombre AS NombreCliente, ve.Placa
    FROM Facturas f
    JOIN Citas ci ON ci.CitaID = f.CitaID
    JOIN Clientes cl ON cl.ClienteID = ci.ClienteID
    JOIN Vehiculos ve ON ve.VehiculoID = ci.VehiculoID
    ORDER BY f.FechaEmision DESC
  `);
  return resultado.recordset;
}

async function obtenerPorCita(citaId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CitaID', sql.Int, citaId)
    .query('SELECT FacturaID, CitaID, FechaEmision, Subtotal, Impuesto, Total, MetodoPago, EstadoPago FROM Facturas WHERE CitaID = @CitaID');
  return resultado.recordset[0] || null;
}

// modificadoPor (H7): el correo del dueno que genera/cobra la factura
// (solo dueno puede, ver facturasAdminRoutes.js).
async function crear({ citaId, subtotal, impuesto, total, metodoPago, modificadoPor }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CitaID', sql.Int, citaId)
    .input('Subtotal', sql.Decimal(10, 2), subtotal)
    .input('Impuesto', sql.Decimal(10, 2), impuesto)
    .input('Total', sql.Decimal(10, 2), total)
    .input('MetodoPago', sql.NVarChar(30), metodoPago)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Insertado TABLE (
        FacturaID INT, CitaID INT, FechaEmision DATETIME2, Subtotal DECIMAL(10,2),
        Impuesto DECIMAL(10,2), Total DECIMAL(10,2), MetodoPago NVARCHAR(30), EstadoPago NVARCHAR(20)
      );
      INSERT INTO Facturas (CitaID, Subtotal, Impuesto, Total, MetodoPago, EstadoPago, ModificadoPor)
      OUTPUT INSERTED.FacturaID, INSERTED.CitaID, INSERTED.FechaEmision, INSERTED.Subtotal, INSERTED.Impuesto, INSERTED.Total, INSERTED.MetodoPago, INSERTED.EstadoPago
      INTO @Insertado
      VALUES (@CitaID, @Subtotal, @Impuesto, @Total, @MetodoPago, 'Pendiente', @ModificadoPor);
      SELECT * FROM @Insertado;
    `);
  return resultado.recordset[0];
}

async function marcarPagada(facturaId, modificadoPor) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('FacturaID', sql.Int, facturaId)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Actualizado TABLE (FacturaID INT, EstadoPago NVARCHAR(20));
      UPDATE Facturas
      SET EstadoPago = 'Pagada', ModificadoPor = @ModificadoPor
      OUTPUT INSERTED.FacturaID, INSERTED.EstadoPago INTO @Actualizado
      WHERE FacturaID = @FacturaID;
      SELECT * FROM @Actualizado;
    `);
  return resultado.recordset[0] || null;
}

module.exports = { obtenerTodas, obtenerPorCita, crear, marcarPagada };
