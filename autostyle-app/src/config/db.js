/**
 * CAPA DE DATOS (BD) - Conexion a SQL Server
 * ---------------------------------------------------------------
**/
require('dotenv').config();
const sql = require('mssql');

const config = {
  server: process.env.DB_SERVER || 'localhost',
  port: Number(process.env.DB_PORT) || 1433,
  database: process.env.DB_DATABASE || 'AutoStyleDB',
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  options: {
    encrypt: process.env.DB_ENCRYPT === 'true',
    trustServerCertificate: true, // util en desarrollo local
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
};

let poolPromise = null;

function getPool() {
  if (!poolPromise) {
    poolPromise = sql.connect(config)
      .then((pool) => {
       
        console.log(`[db] Conectado a servidor="${config.server}" puerto=${config.port} base="${config.database}"`);
        return pool;
      })
      .catch((err) => {
        // si falla la conexion, limpiamos para poder reintentar despues
        poolPromise = null;
        throw err;
      });
  }
  return poolPromise;
}

module.exports = { getPool, sql };
