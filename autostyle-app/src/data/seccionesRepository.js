/**
 * CAPA DE DATOS - Repositorio de Secciones (menu del sitio, H#14)
 */

const { getPool, sql } = require('../config/db');

// Solo las secciones visibles, en el orden que decidio el dueño (sitio publico).
async function obtenerVisibles() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT SeccionID, Nombre, Slug, Orden
    FROM Secciones
    WHERE Visible = 1
    ORDER BY Orden
  `);
  return resultado.recordset;
}

// Todas, visibles o no (para la lista del panel admin).
async function obtenerTodas() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT SeccionID, Nombre, Slug, Orden, Visible
    FROM Secciones
    ORDER BY Orden
  `);
  return resultado.recordset;
}

async function obtenerPorId(seccionId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('SeccionID', sql.Int, seccionId)
    .query('SELECT SeccionID, Nombre, Slug, Orden, Visible FROM Secciones WHERE SeccionID = @SeccionID');
  return resultado.recordset[0] || null;
}

async function crear({ nombre, slug, orden, visible }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Nombre', sql.NVarChar(60), nombre)
    .input('Slug', sql.NVarChar(60), slug)
    .input('Orden', sql.Int, orden)
    .input('Visible', sql.Bit, visible)
    .query(`
      INSERT INTO Secciones (Nombre, Slug, Orden, Visible)
      OUTPUT INSERTED.SeccionID, INSERTED.Nombre, INSERTED.Slug, INSERTED.Orden, INSERTED.Visible
      VALUES (@Nombre, @Slug, @Orden, @Visible)
    `);
  return resultado.recordset[0];
}

async function actualizar(seccionId, { nombre, slug, orden, visible }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('SeccionID', sql.Int, seccionId)
    .input('Nombre', sql.NVarChar(60), nombre)
    .input('Slug', sql.NVarChar(60), slug)
    .input('Orden', sql.Int, orden)
    .input('Visible', sql.Bit, visible)
    .query(`
      UPDATE Secciones
      SET Nombre = @Nombre, Slug = @Slug, Orden = @Orden, Visible = @Visible
      OUTPUT INSERTED.SeccionID, INSERTED.Nombre, INSERTED.Slug, INSERTED.Orden, INSERTED.Visible
      WHERE SeccionID = @SeccionID
    `);
  return resultado.recordset[0] || null;
}

async function eliminar(seccionId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('SeccionID', sql.Int, seccionId)
    .query('DELETE FROM Secciones WHERE SeccionID = @SeccionID');
  return resultado.rowsAffected[0] > 0;
}

module.exports = { obtenerVisibles, obtenerTodas, obtenerPorId, crear, actualizar, eliminar };
