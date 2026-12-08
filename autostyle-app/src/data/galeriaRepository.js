/**
 * CAPA DE DATOS - Repositorio de Galeria (H#2)
 */

const { getPool, sql } = require('../config/db');

// Trae las fotos activas, con el nombre del servicio al que pertenecen.
// Si se pasa servicioId, filtra solo las de ese servicio.
async function obtenerActivas(servicioId) {
  const pool = await getPool();
  const request = pool.request();

  let filtro = '';
  if (servicioId) {
    request.input('ServicioID', sql.Int, servicioId);
    filtro = 'AND g.ServicioID = @ServicioID';
  }

  const resultado = await request.query(`
    SELECT g.GaleriaID, g.Titulo, g.Descripcion, g.ImagenAntesURL,
           g.ImagenDespuesURL, g.FechaPublicacion,
           g.ServicioID, s.Nombre AS NombreServicio
    FROM Galeria g
    JOIN Servicios s ON s.ServicioID = g.ServicioID
    WHERE g.Activo = 1 ${filtro}
    ORDER BY g.FechaPublicacion DESC
  `);
  return resultado.recordset;
}

module.exports = { obtenerActivas };
