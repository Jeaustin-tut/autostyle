/**
 * Conexion a SQL Server de la API del TSE simulado.
 * ---------------------------------------------------------------
 * Es la base TSE_Simulado, distinta de AutoStyleDB. Las variables son las
 * mismas que usa autostyle-app pero con prefijo TSE_ (si no estan, se
 * usan las DB_ de siempre como respaldo, excepto la base de datos, que
 * por defecto es TSE_Simulado y nunca AutoStyleDB).
 */

require('dotenv').config();
const sql = require('mssql');

function configuracion() {
  const puerto = Number(process.env.TSE_DB_PORT || process.env.DB_PORT) || undefined;
  const config = {
    server: process.env.TSE_DB_SERVER || process.env.DB_SERVER || 'localhost',
    database: process.env.TSE_DB_DATABASE || 'TSE_Simulado',
    user: process.env.TSE_DB_USER || process.env.DB_USER,
    password: process.env.TSE_DB_PASSWORD || process.env.DB_PASSWORD,
    options: {
      encrypt: (process.env.TSE_DB_ENCRYPT || process.env.DB_ENCRYPT) === 'true',
      trustServerCertificate: true, // desarrollo local
    },
    pool: { max: 5, min: 0, idleTimeoutMillis: 30000 },
  };
  // Con instancia con nombre (SERVIDOR\INSTANCIA) no se manda puerto: SQL Browser lo resuelve.
  if (puerto && !config.server.includes('\\')) config.port = puerto;
  return config;
}

let poolPromise = null;

function getPool() {
  if (!poolPromise) {
    const config = configuracion();
    poolPromise = new sql.ConnectionPool(config)
      .connect()
      .then((pool) => {
        console.log(`[db] Conectado a servidor="${config.server}" base="${config.database}"`);
        return pool;
      })
      .catch((error) => {
        poolPromise = null; // permite reintentar en la siguiente consulta
        throw error;
      });
  }
  return poolPromise;
}

module.exports = { getPool, sql };
