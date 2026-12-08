/**
 * CAPA DE DATOS - Repositorio de Reseñas (H#12)
 */

const { getPool } = require('../config/db');

// Trae solo las reseñas aprobadas, las mas recientes primero.
async function obtenerAprobadas() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT ResenaID, NombreCliente, Calificacion, Comentario, Fecha
    FROM Resenas
    WHERE Aprobada = 1
    ORDER BY Fecha DESC
  `);
  return resultado.recordset;
}

// Promedio de calificacion, solo con las aprobadas.
async function obtenerPromedio() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT AVG(CAST(Calificacion AS DECIMAL(3,2))) AS Promedio, COUNT(*) AS Total
    FROM Resenas
    WHERE Aprobada = 1
  `);
  return resultado.recordset[0];
}

module.exports = { obtenerAprobadas, obtenerPromedio };
