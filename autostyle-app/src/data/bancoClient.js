/**
 * CAPA DE DATOS - Cliente de la API del banco (simulado)
 * ---------------------------------------------------------------
 * AutoStyle no procesa tarjetas: le manda los datos al "banco" por HTTP
 * (carpeta banco-simulado, puerto 4000) y el banco responde si el pago se
 * aprobo. Este archivo es el unico lugar de Node que le habla al banco.
 *
 * Variables de entorno (opcionales; .env en local):
 *   BANCO_API_URL  donde esta el banco (default http://localhost:4000)
 *   BANCO_API_KEY  la llave del comercio (default: la de demostracion del banco simulado)
 *
 * Que devuelve cada llamada:
 *   - pago aprobado  -> { aprobado: true, referencia, ... }
 *   - pago rechazado -> { aprobado: false, codigo, mensaje, referencia }   (HTTP 402 del banco)
 *   - datos mal puestos, banco apagado o llave mala -> lanza BancoError
 */

const TIEMPO_LIMITE_MS = 8000;

class BancoError extends Error {
  constructor(status, mensaje, campos) {
    super(mensaje);
    this.status = status;
    this.campos = campos;
  }
}

function urlBase() {
  return (process.env.BANCO_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
}

function llaveComercio() {
  return process.env.BANCO_API_KEY || 'autostyle-comercio-demo-2026';
}

async function enviar(ruta, cuerpo) {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIEMPO_LIMITE_MS);

  let respuesta;
  try {
    respuesta = await fetch(`${urlBase()}${ruta}`, {
      method: 'POST',
      headers: { 'X-API-Key': llaveComercio(), 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: control.signal,
    });
  } catch (error) {
    // Ojo: aqui NUNCA se escribe el cuerpo (trae el numero de tarjeta).
    console.error(`[banco] No se pudo llegar al banco (${urlBase()}):`, error.message);
    throw new BancoError(503, 'No pudimos comunicarnos con el banco. Intenta de nuevo en un momento.');
  } finally {
    clearTimeout(temporizador);
  }

  const datos = await respuesta.json().catch(() => null);

  if ((respuesta.status === 200 || respuesta.status === 402) && datos && typeof datos.aprobado === 'boolean') {
    return datos;
  }
  if (respuesta.status === 401) {
    console.error('[banco] El banco rechazo la llave del comercio: BANCO_API_KEY no coincide en los dos lados.');
    throw new BancoError(502, 'La conexión con el banco no está autorizada. Avisa al administrador.');
  }
  if (respuesta.status === 400 && datos) {
    throw new BancoError(400, datos.mensaje || 'Datos de pago inválidos.', datos.campos);
  }
  console.error(`[banco] Respuesta inesperada del banco: HTTP ${respuesta.status}`);
  throw new BancoError(502, 'El banco respondió con un error. Intenta de nuevo.');
}

function pagarConTarjeta({ numero, vencimiento, cvv, monto, descripcion }) {
  return enviar('/api/pagos/tarjeta', { numero, vencimiento, cvv, monto, descripcion });
}

function pagarConSinpe({ telefono, monto, descripcion }) {
  return enviar('/api/pagos/sinpe', { telefono, monto, descripcion });
}

module.exports = { BancoError, pagarConTarjeta, pagarConSinpe };
