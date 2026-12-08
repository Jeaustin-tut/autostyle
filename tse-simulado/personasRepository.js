/**
 * Acceso a la base TSE_Simulado (unico archivo que escribe SQL).
 */

const { getPool, sql } = require('./db');

async function buscar(tipo, identificacion) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Tipo', sql.VarChar(10), tipo)
    .input('Identificacion', sql.VarChar(12), identificacion)
    .query(`
      SELECT Tipo, Identificacion, Nombre, PrimerApellido, SegundoApellido, FechaNacimiento, Nacionalidad
      FROM dbo.Personas
      WHERE Tipo = @Tipo AND Identificacion = @Identificacion
    `);
  return resultado.recordset[0] || null;
}

/** Deja constancia de la consulta (con la identificacion enmascarada). Si falla, no estorba a la consulta. */
async function registrarConsulta(tipo, identificacionMascara, encontrada) {
  try {
    const pool = await getPool();
    await pool
      .request()
      .input('Tipo', sql.VarChar(10), tipo)
      .input('Mascara', sql.VarChar(12), identificacionMascara)
      .input('Encontrada', sql.Bit, encontrada ? 1 : 0)
      .query('INSERT INTO dbo.Consultas (Tipo, IdentificacionMascara, Encontrada) VALUES (@Tipo, @Mascara, @Encontrada)');
  } catch (error) {
    console.error('[tse] No se pudo registrar la consulta:', error.message);
  }
}

async function probarConexion() {
  const pool = await getPool();
  await pool.request().query('SELECT 1 AS Ok');
}

module.exports = { buscar, registrarConsulta, probarConexion };
