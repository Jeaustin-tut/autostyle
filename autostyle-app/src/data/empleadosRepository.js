/**
 * CAPA DE DATOS - Repositorio de Empleados (H#18)
 */

const { getPool, sql } = require('../config/db');

async function obtenerActivos() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT EmpleadoID, Nombre, Telefono, Puesto, Activo
    FROM Empleados
    WHERE Activo = 1
    ORDER BY Nombre
  `);
  return resultado.recordset;
}

async function obtenerTodos() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT EmpleadoID, Nombre, Telefono, Puesto, Activo
    FROM Empleados
    ORDER BY Nombre
  `);
  return resultado.recordset;
}

async function obtenerPorId(empleadoId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('EmpleadoID', sql.Int, empleadoId)
    .query('SELECT EmpleadoID, Nombre, Telefono, Puesto, Activo FROM Empleados WHERE EmpleadoID = @EmpleadoID');
  return resultado.recordset[0] || null;
}

async function crear({ nombre, telefono, puesto, activo }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Nombre', sql.NVarChar(150), nombre)
    .input('Telefono', sql.NVarChar(20), telefono || null)
    .input('Puesto', sql.NVarChar(60), puesto || null)
    .input('Activo', sql.Bit, activo)
    .query(`
      INSERT INTO Empleados (Nombre, Telefono, Puesto, Activo)
      OUTPUT INSERTED.EmpleadoID, INSERTED.Nombre, INSERTED.Telefono, INSERTED.Puesto, INSERTED.Activo
      VALUES (@Nombre, @Telefono, @Puesto, @Activo)
    `);
  return resultado.recordset[0];
}

async function actualizar(empleadoId, { nombre, telefono, puesto, activo }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('EmpleadoID', sql.Int, empleadoId)
    .input('Nombre', sql.NVarChar(150), nombre)
    .input('Telefono', sql.NVarChar(20), telefono || null)
    .input('Puesto', sql.NVarChar(60), puesto || null)
    .input('Activo', sql.Bit, activo)
    .query(`
      UPDATE Empleados
      SET Nombre = @Nombre, Telefono = @Telefono, Puesto = @Puesto, Activo = @Activo
      OUTPUT INSERTED.EmpleadoID, INSERTED.Nombre, INSERTED.Telefono, INSERTED.Puesto, INSERTED.Activo
      WHERE EmpleadoID = @EmpleadoID
    `);
  return resultado.recordset[0] || null;
}

module.exports = { obtenerActivos, obtenerTodos, obtenerPorId, crear, actualizar };
