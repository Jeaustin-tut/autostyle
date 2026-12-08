/**
 * TSE SIMULADO - arranque
 * ---------------------------------------------------------------
 *     npm install        (una sola vez)
 *     npm start          ->  http://localhost:4100
 *
 */

require('dotenv').config();
const { crearApp } = require('./app');
const repositorio = require('./personasRepository');

const PUERTO = Number(process.env.TSE_PORT) || 4100;

crearApp(repositorio).listen(PUERTO, () => {
  console.log(`TSE simulado escuchando en http://localhost:${PUERTO}`);
  repositorio
    .probarConexion()
    .catch((error) => console.error(`[tse] Aviso: todavía no hay conexión con la base TSE_Simulado (${error.message}). Revisa el .env y que hayas corrido crear_tse_simulado.sql.`));
});
