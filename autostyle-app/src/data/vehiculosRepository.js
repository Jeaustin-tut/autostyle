/**
 * CAPA DE DATOS - Repositorio de Vehiculos (H#17)
 */

const { getPool, sql } = require('../config/db');

async function obtenerTodos() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT v.VehiculoID, v.ClienteID, c.Nombre AS NombreCliente, v.Marca, v.Modelo, v.Anio, v.Placa, v.Color
    FROM Vehiculos v
    JOIN Clientes c ON c.ClienteID = v.ClienteID
    ORDER BY v.Placa
  `);
  return resultado.recordset;
}

async function obtenerPorCliente(clienteId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .query('SELECT VehiculoID, ClienteID, Marca, Modelo, Anio, Placa, Color FROM Vehiculos WHERE ClienteID = @ClienteID ORDER BY Placa');
  return resultado.recordset;
}

async function obtenerPorId(vehiculoId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('VehiculoID', sql.Int, vehiculoId)
    .query('SELECT VehiculoID, ClienteID, Marca, Modelo, Anio, Placa, Color FROM Vehiculos WHERE VehiculoID = @VehiculoID');
  return resultado.recordset[0] || null;
}

// modificadoPor (H7): el correo del dueno/empleado que lo crea desde
// el panel, o el correo del propio cliente cuando lo agrega el mismo
// desde "Mis vehiculos" (ver vehiculosClienteRoutes.js).
async function crear({ clienteId, marca, modelo, anio, placa, color, modificadoPor }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('Marca', sql.NVarChar(60), marca)
    .input('Modelo', sql.NVarChar(60), modelo)
    .input('Anio', sql.Int, anio || null)
    .input('Placa', sql.NVarChar(15), placa)
    .input('Color', sql.NVarChar(40), color || null)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Insertado TABLE (
        VehiculoID INT, ClienteID INT, Marca NVARCHAR(60), Modelo NVARCHAR(60),
        Anio INT, Placa NVARCHAR(15), Color NVARCHAR(40)
      );
      INSERT INTO Vehiculos (ClienteID, Marca, Modelo, Anio, Placa, Color, ModificadoPor)
      OUTPUT INSERTED.VehiculoID, INSERTED.ClienteID, INSERTED.Marca, INSERTED.Modelo, INSERTED.Anio, INSERTED.Placa, INSERTED.Color
      INTO @Insertado
      VALUES (@ClienteID, @Marca, @Modelo, @Anio, @Placa, @Color, @ModificadoPor);
      SELECT * FROM @Insertado;
    `);
  return resultado.recordset[0];
}

async function actualizar(vehiculoId, { clienteId, marca, modelo, anio, placa, color, modificadoPor }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('VehiculoID', sql.Int, vehiculoId)
    .input('ClienteID', sql.Int, clienteId)
    .input('Marca', sql.NVarChar(60), marca)
    .input('Modelo', sql.NVarChar(60), modelo)
    .input('Anio', sql.Int, anio || null)
    .input('Placa', sql.NVarChar(15), placa)
    .input('Color', sql.NVarChar(40), color || null)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Actualizado TABLE (
        VehiculoID INT, ClienteID INT, Marca NVARCHAR(60), Modelo NVARCHAR(60),
        Anio INT, Placa NVARCHAR(15), Color NVARCHAR(40)
      );
      UPDATE Vehiculos
      SET ClienteID = @ClienteID, Marca = @Marca, Modelo = @Modelo, Anio = @Anio, Placa = @Placa, Color = @Color,
          ModificadoPor = @ModificadoPor
      OUTPUT INSERTED.VehiculoID, INSERTED.ClienteID, INSERTED.Marca, INSERTED.Modelo, INSERTED.Anio, INSERTED.Placa, INSERTED.Color
      INTO @Actualizado
      WHERE VehiculoID = @VehiculoID;
      SELECT * FROM @Actualizado;
    `);
  return resultado.recordset[0] || null;
}

// H7: antes de borrar, primero se guarda QUIEN borra en ModificadoPor
// (un UPDATE normal) y LUEGO se borra - asi el trigger de DELETE
// (que solo puede leer la fila ya borrada, via "deleted") tambien
// sabe quien fue, en vez de quedarse con el ModificadoPor viejo de
// cuando el vehiculo se creo o se edito por ultima vez.
async function eliminar(vehiculoId, modificadoPor) {
  const pool = await getPool();
  await pool
    .request()
    .input('VehiculoID', sql.Int, vehiculoId)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query('UPDATE Vehiculos SET ModificadoPor = @ModificadoPor WHERE VehiculoID = @VehiculoID');

  const resultado = await pool
    .request()
    .input('VehiculoID', sql.Int, vehiculoId)
    .query('DELETE FROM Vehiculos WHERE VehiculoID = @VehiculoID');
  return resultado.rowsAffected[0] > 0;
}

module.exports = { obtenerTodos, obtenerPorCliente, obtenerPorId, crear, actualizar, eliminar };
