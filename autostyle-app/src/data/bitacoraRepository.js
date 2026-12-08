/**
 * CAPA DE DATOS - Repositorio de Bitacora (H7)
 * ---------------------------------------------------------------
 * Lee la tabla Bitacora que llenan los TRIGGERS de
 * sql/migracion_bitacora_triggers.sql. Esta capa NUNCA escribe en
 * Bitacora: todo lo que hay ahi lo pone la base de datos sola, esto
 * es solo para que el panel (vista de Dueño) la pueda consultar.
 */

const { getPool, sql } = require('../config/db');

const TAMANO_PAGINA = 50;

// Lista las filas mas recientes primero, con filtros opcionales
// (tabla, accion, y un rango de fechas) y paginacion simple.
async function listar({ tabla, accion, desde, hasta, pagina } = {}) {
  const pool = await getPool();
  const paginaNum = Number.isInteger(pagina) && pagina > 0 ? pagina : 1;
  const offset = (paginaNum - 1) * TAMANO_PAGINA;

  const condiciones = [];
  const request = pool.request();

  if (tabla) {
    condiciones.push('Tabla = @Tabla');
    request.input('Tabla', sql.NVarChar(50), tabla);
  }
  if (accion) {
    condiciones.push('Accion = @Accion');
    request.input('Accion', sql.NVarChar(40), accion);
  }
  if (desde) {
    condiciones.push('Fecha >= @Desde');
    request.input('Desde', sql.DateTime2, desde);
  }
  if (hasta) {
    condiciones.push('Fecha <= @Hasta');
    request.input('Hasta', sql.DateTime2, hasta);
  }

  const whereSql = condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';

  request.input('Offset', sql.Int, offset);
  request.input('TamanoPagina', sql.Int, TAMANO_PAGINA);

  const resultado = await request.query(`
    SELECT BitacoraID, Fecha, Tabla, Accion, RegistroID, ModificadoPor, Detalle
    FROM Bitacora
    ${whereSql}
    ORDER BY Fecha DESC, BitacoraID DESC
    OFFSET @Offset ROWS FETCH NEXT @TamanoPagina ROWS ONLY
  `);
  return resultado.recordset;
}

// Cuenta el total que coincide con los mismos filtros, para que el
// panel pueda mostrar "pagina X de Y" sin traer todas las filas.
async function contar({ tabla, accion, desde, hasta } = {}) {
  const pool = await getPool();
  const condiciones = [];
  const request = pool.request();

  if (tabla) {
    condiciones.push('Tabla = @Tabla');
    request.input('Tabla', sql.NVarChar(50), tabla);
  }
  if (accion) {
    condiciones.push('Accion = @Accion');
    request.input('Accion', sql.NVarChar(40), accion);
  }
  if (desde) {
    condiciones.push('Fecha >= @Desde');
    request.input('Desde', sql.DateTime2, desde);
  }
  if (hasta) {
    condiciones.push('Fecha <= @Hasta');
    request.input('Hasta', sql.DateTime2, hasta);
  }

  const whereSql = condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';
  const resultado = await request.query(`SELECT COUNT(*) AS Total FROM Bitacora ${whereSql}`);
  return resultado.recordset[0].Total;
}

// Las tablas y acciones posibles, para llenar los <select> de filtro
// en el panel sin tener que escribirlas a mano otra vez ahi.
async function obtenerTablasDistintas() {
  const pool = await getPool();
  const resultado = await pool.request().query('SELECT DISTINCT Tabla FROM Bitacora ORDER BY Tabla');
  return resultado.recordset.map((fila) => fila.Tabla);
}

async function obtenerAccionesDistintas() {
  const pool = await getPool();
  const resultado = await pool.request().query('SELECT DISTINCT Accion FROM Bitacora ORDER BY Accion');
  return resultado.recordset.map((fila) => fila.Accion);
}

module.exports = {
  TAMANO_PAGINA,
  listar,
  contar,
  obtenerTablasDistintas,
  obtenerAccionesDistintas,
};
