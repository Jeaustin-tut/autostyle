/**
 * CAPA DE DATOS - Repositorio de Cotizaciones (H#4, H#5, H#6)
 */

const { getPool, sql } = require('../config/db');

// Guarda una nueva solicitud de cotizacion y devuelve el registro creado
// (incluido el CotizacionID que se muestra en la pantalla de confirmacion, H#6).
async function crear({ nombre, telefono, servicioInteres, mensaje }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Nombre', sql.NVarChar(150), nombre)
    .input('Telefono', sql.NVarChar(20), telefono)
    .input('ServicioInteres', sql.Int, servicioInteres || null)
    .input('Mensaje', sql.NVarChar(1000), mensaje || null)
    .query(`
      INSERT INTO Cotizaciones (Nombre, Telefono, ServicioInteres, Mensaje, Estado)
      OUTPUT INSERTED.CotizacionID, INSERTED.FechaSolicitud, INSERTED.Estado
      VALUES (@Nombre, @Telefono, @ServicioInteres, @Mensaje, 'Pendiente')
    `);
  return resultado.recordset[0];
}

// --- A partir de aqui: para el panel de administracion (H#15) ---

// Trae todas las cotizaciones con el nombre del servicio (si aplica),
// las mas recientes primero.
async function obtenerTodas() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT c.CotizacionID, c.Nombre, c.Telefono, c.Mensaje, c.FechaSolicitud, c.Estado,
           c.ServicioInteres, s.Nombre AS NombreServicio
    FROM Cotizaciones c
    LEFT JOIN Servicios s ON s.ServicioID = c.ServicioInteres
    ORDER BY c.FechaSolicitud DESC
  `);
  return resultado.recordset;
}

async function obtenerPorId(cotizacionId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CotizacionID', sql.Int, cotizacionId)
    .query('SELECT CotizacionID, Nombre, Telefono, Mensaje, FechaSolicitud, Estado, ServicioInteres FROM Cotizaciones WHERE CotizacionID = @CotizacionID');
  return resultado.recordset[0] || null;
}

// Cambia el estado de seguimiento (H#15): Pendiente -> Contactado -> Cerrada.
async function actualizarEstado(cotizacionId, estado) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CotizacionID', sql.Int, cotizacionId)
    .input('Estado', sql.NVarChar(20), estado)
    .query(`
      UPDATE Cotizaciones
      SET Estado = @Estado
      OUTPUT INSERTED.CotizacionID, INSERTED.Estado
      WHERE CotizacionID = @CotizacionID
    `);
  return resultado.recordset[0] || null;
}

module.exports = { crear, obtenerTodas, obtenerPorId, actualizarEstado };
