/**
 * CAPA DE DATOS - Repositorio de Citas (H#18) y CitaDetalle (H#19)
 */

const { getPool, sql } = require('../config/db');

// Lista todas las citas con los nombres ya resueltos (cliente, vehiculo, empleado),
// para no tener que hacer otra consulta por cada fila en el panel.
async function obtenerTodas() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT ci.CitaID, ci.FechaHora, ci.Estado, ci.Notas,
           cl.ClienteID, cl.Nombre AS NombreCliente,
           ve.VehiculoID, ve.Placa, ve.Marca, ve.Modelo,
           em.EmpleadoID, em.Nombre AS NombreEmpleado
    FROM Citas ci
    JOIN Clientes cl ON cl.ClienteID = ci.ClienteID
    JOIN Vehiculos ve ON ve.VehiculoID = ci.VehiculoID
    JOIN Empleados em ON em.EmpleadoID = ci.EmpleadoID
    ORDER BY ci.FechaHora DESC
  `);
  return resultado.recordset;
}

async function obtenerPorId(citaId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CitaID', sql.Int, citaId)
    .query(`
      SELECT ci.CitaID, ci.FechaHora, ci.Estado, ci.Notas,
             cl.ClienteID, cl.Nombre AS NombreCliente,
             ve.VehiculoID, ve.Placa, ve.Marca, ve.Modelo,
             em.EmpleadoID, em.Nombre AS NombreEmpleado
      FROM Citas ci
      JOIN Clientes cl ON cl.ClienteID = ci.ClienteID
      JOIN Vehiculos ve ON ve.VehiculoID = ci.VehiculoID
      JOIN Empleados em ON em.EmpleadoID = ci.EmpleadoID
      WHERE ci.CitaID = @CitaID
    `);
  return resultado.recordset[0] || null;
}

// modificadoPor (H7): el correo de quien crea/edita la cita (dueno o
// empleado - ambos pueden manejar citas).
// pedidoId es opcional: las citas que crea el panel a mano van sin pedido (NULL);
// las que se generan solas al confirmar un pedido guardan de cual vienen.
async function crear({ clienteId, vehiculoId, empleadoId, fechaHora, notas, modificadoPor, pedidoId }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('VehiculoID', sql.Int, vehiculoId)
    .input('EmpleadoID', sql.Int, empleadoId)
    .input('FechaHora', sql.DateTime2, fechaHora)
    .input('Notas', sql.NVarChar(500), notas || null)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .input('PedidoID', sql.Int, pedidoId || null)
    .query(`
      DECLARE @Insertado TABLE (CitaID INT, FechaHora DATETIME2, Estado NVARCHAR(20));
      INSERT INTO Citas (ClienteID, VehiculoID, EmpleadoID, FechaHora, Estado, Notas, ModificadoPor, PedidoID)
      OUTPUT INSERTED.CitaID, INSERTED.FechaHora, INSERTED.Estado
      INTO @Insertado
      VALUES (@ClienteID, @VehiculoID, @EmpleadoID, @FechaHora, 'Programada', @Notas, @ModificadoPor, @PedidoID);
      SELECT * FROM @Insertado;
    `);
  return resultado.recordset[0];
}

// Las citas que nacieron de un pedido (una por vehiculo).
async function obtenerPorPedido(pedidoId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('PedidoID', sql.Int, pedidoId)
    .query('SELECT CitaID, VehiculoID, Estado FROM Citas WHERE PedidoID = @PedidoID ORDER BY CitaID');
  return resultado.recordset;
}

async function actualizar(citaId, { clienteId, vehiculoId, empleadoId, fechaHora, notas, modificadoPor }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CitaID', sql.Int, citaId)
    .input('ClienteID', sql.Int, clienteId)
    .input('VehiculoID', sql.Int, vehiculoId)
    .input('EmpleadoID', sql.Int, empleadoId)
    .input('FechaHora', sql.DateTime2, fechaHora)
    .input('Notas', sql.NVarChar(500), notas || null)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Actualizado TABLE (CitaID INT);
      UPDATE Citas
      SET ClienteID = @ClienteID, VehiculoID = @VehiculoID, EmpleadoID = @EmpleadoID,
          FechaHora = @FechaHora, Notas = @Notas, ModificadoPor = @ModificadoPor
      OUTPUT INSERTED.CitaID INTO @Actualizado
      WHERE CitaID = @CitaID;
      SELECT * FROM @Actualizado;
    `);
  return resultado.recordset[0] || null;
}

// Cambia solo el estado (Programada -> En proceso -> Completada, o Cancelada).
async function actualizarEstado(citaId, estado, modificadoPor) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CitaID', sql.Int, citaId)
    .input('Estado', sql.NVarChar(20), estado)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Actualizado TABLE (CitaID INT, Estado NVARCHAR(20));
      UPDATE Citas
      SET Estado = @Estado, ModificadoPor = @ModificadoPor
      OUTPUT INSERTED.CitaID, INSERTED.Estado INTO @Actualizado
      WHERE CitaID = @CitaID;
      SELECT * FROM @Actualizado;
    `);
  return resultado.recordset[0] || null;
}

// --- CitaDetalle (H#19): los servicios que se le hicieron a una cita ---

async function obtenerDetalle(citaId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CitaID', sql.Int, citaId)
    .query(`
      SELECT cd.CitaDetalleID, cd.CitaID, cd.ServicioID, s.Nombre AS NombreServicio, cd.PrecioAplicado
      FROM CitaDetalle cd
      JOIN Servicios s ON s.ServicioID = cd.ServicioID
      WHERE cd.CitaID = @CitaID
      ORDER BY cd.CitaDetalleID
    `);
  return resultado.recordset;
}

// Agrega un servicio a la cita, "congelando" su precio actual (PrecioAplicado).
async function agregarDetalle(citaId, servicioId, precioAplicado) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CitaID', sql.Int, citaId)
    .input('ServicioID', sql.Int, servicioId)
    .input('PrecioAplicado', sql.Decimal(10, 2), precioAplicado)
    .query(`
      INSERT INTO CitaDetalle (CitaID, ServicioID, PrecioAplicado)
      OUTPUT INSERTED.CitaDetalleID, INSERTED.CitaID, INSERTED.ServicioID, INSERTED.PrecioAplicado
      VALUES (@CitaID, @ServicioID, @PrecioAplicado)
    `);
  return resultado.recordset[0];
}

async function eliminarDetalle(citaDetalleId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CitaDetalleID', sql.Int, citaDetalleId)
    .query('DELETE FROM CitaDetalle WHERE CitaDetalleID = @CitaDetalleID');
  return resultado.rowsAffected[0] > 0;
}

module.exports = {
  obtenerTodas,
  obtenerPorId,
  obtenerPorPedido,
  crear,
  actualizar,
  actualizarEstado,
  obtenerDetalle,
  agregarDetalle,
  eliminarDetalle,
};
