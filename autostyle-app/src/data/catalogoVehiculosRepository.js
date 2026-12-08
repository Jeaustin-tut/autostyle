/**
 * CAPA DE DATOS - Catalogo de vehiculos (marca -> modelo -> año)
 * ---------------------------------------------------------------
 * Alimenta los selectores en cascada de "Mis vehiculos". Nada de esto
 * viene precargado en el HTML ni en el JS: cada lista se pide a la
 * base de datos solo cuando se elige el nivel anterior (ver
 * sql/migracion_catalogo_vehiculos.sql para la estructura).
 *
 * Esto es SOLO el catalogo para elegir. La tabla Vehiculos sigue
 * guardando marca, modelo y año como texto, igual que antes.
 */

const { getPool, sql } = require('../config/db');

async function obtenerMarcas() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT MarcaID, Nombre
    FROM MarcasVehiculo
    ORDER BY Nombre
  `);
  return resultado.recordset;
}

async function obtenerModelosPorMarca(marcaId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('MarcaID', sql.Int, marcaId)
    .query(`
      SELECT ModeloID, Nombre
      FROM ModelosVehiculo
      WHERE MarcaID = @MarcaID
      ORDER BY Nombre
    `);
  return resultado.recordset;
}

async function obtenerModeloPorId(modeloId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ModeloID', sql.Int, modeloId)
    .query(`
      SELECT ModeloID, MarcaID, Nombre, AnioDesde, AnioHasta
      FROM ModelosVehiculo
      WHERE ModeloID = @ModeloID
    `);
  return resultado.recordset[0] || null;
}

async function marcaExiste(marcaId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('MarcaID', sql.Int, marcaId)
    .query('SELECT 1 AS Existe FROM MarcasVehiculo WHERE MarcaID = @MarcaID');
  return resultado.recordset.length > 0;
}

module.exports = { obtenerMarcas, obtenerModelosPorMarca, obtenerModeloPorId, marcaExiste };
