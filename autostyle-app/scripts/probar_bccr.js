/**
 * Diagnostico de la API del BCCR (tipo de cambio).
 * ---------------------------------------------------------------
 * Uso (dentro de la carpeta autostyle-app):
 *     node scripts/probar_bccr.js
 *
 * Lee BCCR_TOKEN del .env, le pide al BCCR el tipo de cambio de compra (317)
 * y venta (318) y muestra la respuesta CRUDA y lo que entendio AutoStyle.
 * Sirve para saber, en 5 segundos, si el token funciona y si el formato de la
 * respuesta es el que se espera. No imprime el token.
 */

require('dotenv').config();
const bccr = require('../src/data/bccrClient');

async function main() {
  if (!bccr.configurado()) {
    console.log('Falta BCCR_TOKEN en el archivo .env (BCCR_TOKEN=tu_token, sin comillas ni espacios).');
    process.exitCode = 1;
    return;
  }

  const hasta = new Date();
  const desde = new Date(hasta.getTime() - 7 * 24 * 60 * 60 * 1000);

  for (const [codigo, nombre] of [[317, 'COMPRA'], [318, 'VENTA']]) {
    console.log(`\n=== Indicador ${codigo} (${nombre}) del ${bccr.fechaBccr(desde)} al ${bccr.fechaBccr(hasta)} ===`);
    try {
      const texto = await bccr.pedirTexto(codigo, desde, hasta);
      console.log('Respuesta cruda (primeros 1500 caracteres):');
      console.log(texto.slice(0, 1500));
      console.log('Lo que entendió AutoStyle:', JSON.stringify(bccr.extraerSerie(texto)));
    } catch (error) {
      console.log('ERROR:', error.message);
      if (error.detalle) console.log('Lo que dijo el BCCR:', error.detalle);
      process.exitCode = 1;
    }
  }

  console.log('\n=== Resultado final ===');
  try {
    console.log(await bccr.obtener());
  } catch (error) {
    console.log('ERROR:', error.message);
    process.exitCode = 1;
  }
}

main();
