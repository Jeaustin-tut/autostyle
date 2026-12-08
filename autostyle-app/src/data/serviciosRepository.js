/**
 * CAPA DE DATOS - Repositorio de Servicios
 * ---------------------------------------------------------------
 * Un "repositorio" es un archivo cuya unica responsabilidad es
 * hablar con una tabla de la base de datos (aqui: Servicios).
 * No tiene reglas de negocio, solo consultas SQL. La capa de
 * negocio (src/services/serviciosService.js) es quien lo usa.
 */

const { getPool, sql } = require('../config/db');

// Trae solo los servicios activos (H#1), ordenados por nombre.
async function obtenerActivos() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT ServicioID, Nombre, Descripcion, Precio, DuracionMinutos
    FROM Servicios
    WHERE Activo = 1
    ORDER BY Nombre
  `);
  return resultado.recordset;
}

// Trae un servicio por su id (util para precargarlo en el formulario, H#5).
async function obtenerPorId(servicioId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ServicioID', sql.Int, servicioId)
    .query(`
      SELECT ServicioID, Nombre, Descripcion, Precio, DuracionMinutos
      FROM Servicios
      WHERE ServicioID = @ServicioID AND Activo = 1
    `);
  return resultado.recordset[0] || null;
}

// --- A partir de aqui: metodos para el panel de administracion (H#13) ---

// Trae TODOS los servicios (activos e inactivos), para la lista del panel.
async function obtenerTodos() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT ServicioID, Nombre, Descripcion, Precio, DuracionMinutos, Activo
    FROM Servicios
    ORDER BY Nombre
  `);
  return resultado.recordset;
}

// modificadoPor (H7): el correo de quien crea el servicio, para la
// Bitacora. Lo rellena serviciosService a partir de req.usuario.Correo.
async function crear({ nombre, descripcion, precio, duracionMinutos, activo, modificadoPor }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Nombre', sql.NVarChar(100), nombre)
    .input('Descripcion', sql.NVarChar(500), descripcion || null)
    .input('Precio', sql.Decimal(10, 2), precio)
    .input('DuracionMinutos', sql.Int, duracionMinutos)
    .input('Activo', sql.Bit, activo)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Insertado TABLE (
        ServicioID INT, Nombre NVARCHAR(100), Descripcion NVARCHAR(500),
        Precio DECIMAL(10,2), DuracionMinutos INT, Activo BIT
      );
      INSERT INTO Servicios (Nombre, Descripcion, Precio, DuracionMinutos, Activo, ModificadoPor)
      OUTPUT INSERTED.ServicioID, INSERTED.Nombre, INSERTED.Descripcion, INSERTED.Precio, INSERTED.DuracionMinutos, INSERTED.Activo
      INTO @Insertado
      VALUES (@Nombre, @Descripcion, @Precio, @DuracionMinutos, @Activo, @ModificadoPor);
      SELECT * FROM @Insertado;
    `);
  return resultado.recordset[0];
}

async function actualizar(servicioId, { nombre, descripcion, precio, duracionMinutos, activo, modificadoPor }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ServicioID', sql.Int, servicioId)
    .input('Nombre', sql.NVarChar(100), nombre)
    .input('Descripcion', sql.NVarChar(500), descripcion || null)
    .input('Precio', sql.Decimal(10, 2), precio)
    .input('DuracionMinutos', sql.Int, duracionMinutos)
    .input('Activo', sql.Bit, activo)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Actualizado TABLE (
        ServicioID INT, Nombre NVARCHAR(100), Descripcion NVARCHAR(500),
        Precio DECIMAL(10,2), DuracionMinutos INT, Activo BIT
      );
      UPDATE Servicios
      SET Nombre = @Nombre, Descripcion = @Descripcion, Precio = @Precio,
          DuracionMinutos = @DuracionMinutos, Activo = @Activo, ModificadoPor = @ModificadoPor
      OUTPUT INSERTED.ServicioID, INSERTED.Nombre, INSERTED.Descripcion, INSERTED.Precio, INSERTED.DuracionMinutos, INSERTED.Activo
      INTO @Actualizado
      WHERE ServicioID = @ServicioID;
      SELECT * FROM @Actualizado;
    `);
  return resultado.recordset[0] || null;
}

// No lo borramos de verdad (podria estar en citas o cotizaciones pasadas):
// lo marcamos inactivo, igual que un "borrado suave". Igual se guarda
// modificadoPor porque para la Bitacora esto SI es un cambio real.
async function desactivar(servicioId, modificadoPor) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ServicioID', sql.Int, servicioId)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query('UPDATE Servicios SET Activo = 0, ModificadoPor = @ModificadoPor WHERE ServicioID = @ServicioID');
  return resultado.rowsAffected[0] > 0;
}

module.exports = { obtenerActivos, obtenerPorId, obtenerTodos, crear, actualizar, desactivar };
