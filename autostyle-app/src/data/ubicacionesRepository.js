/**
 * CAPA DE DATOS - Repositorio de Paises y Ubicaciones
 * ---------------------------------------------------------------

 */

const { getPool, sql } = require('../config/db');

async function obtenerPaises() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT PaisID, Codigo, Nombre, EtiquetaNivel1, EtiquetaNivel2, EtiquetaNivel3
    FROM Paises
    ORDER BY Nombre
  `);
  return resultado.recordset;
}

async function obtenerPaisPorId(paisId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('PaisID', sql.Int, paisId)
    .query(`
      SELECT PaisID, Codigo, Nombre, EtiquetaNivel1, EtiquetaNivel2, EtiquetaNivel3
      FROM Paises
      WHERE PaisID = @PaisID
    `);
  return resultado.recordset[0] || null;
}

// Nivel 1 de un pais (provincias / departamentos). Se ordena por ID
// para respetar el orden oficial en que se cargaron (San Jose, Alajuela,
// Cartago, ...), que es el que la gente espera ver en ese primer nivel.
async function obtenerNivel1PorPais(paisId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('PaisID', sql.Int, paisId)
    .query(`
      SELECT UbicacionID, Nombre
      FROM Ubicaciones
      WHERE PaisID = @PaisID AND Nivel = 1
      ORDER BY UbicacionID
    `);
  return resultado.recordset;
}

// Los hijos directos de una ubicacion (cantones de una provincia, o
// distritos de un canton). Alfabeticos, porque las listas de abajo
// son largas (hasta ~25 corregimientos) y asi se encuentran mas facil.
async function obtenerHijos(padreId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('PadreID', sql.Int, padreId)
    .query(`
      SELECT UbicacionID, Nombre
      FROM Ubicaciones
      WHERE PadreID = @PadreID
      ORDER BY Nombre
    `);
  return resultado.recordset;
}

async function obtenerPorId(ubicacionId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('UbicacionID', sql.Int, ubicacionId)
    .query(`
      SELECT UbicacionID, PaisID, PadreID, Nivel, Nombre
      FROM Ubicaciones
      WHERE UbicacionID = @UbicacionID
    `);
  return resultado.recordset[0] || null;
}

module.exports = {
  obtenerPaises,
  obtenerPaisPorId,
  obtenerNivel1PorPais,
  obtenerHijos,
  obtenerPorId,
};
