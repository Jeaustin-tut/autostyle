/**
 * CAPA DE DATOS - Cliente de la API de socios (Python)
 * ---------------------------------------------------------------
 * A diferencia de los demas repositorios, este NO habla con SQL
 * Server: los socios comerciales los maneja otra API, hecha en
 * Python (carpeta socios-api), que es la unica que toca la tabla
 * SociosComerciales. Este archivo es el unico lugar de Node que le
 * habla por HTTP.
 *
 * Variables de entorno (.env en local, "Configuration" en Azure):
 *   SOCIOS_API_URL  donde esta corriendo la API (default http://localhost:8000)
 *   SOCIOS_API_KEY  la MISMA llave que tiene la API de Python
 *
 * Todo error se convierte en un SociosApiError con el status que
 * ya entiende el panel (400 datos malos, 404, 409 repetido o activo,
 * 502/503 si la API de Python no responde o no acepta la llave).
 */

const TIEMPO_LIMITE_MS = 8000;

class SociosApiError extends Error {
  constructor(status, mensaje, campos) {
    super(mensaje);
    this.status = status;
    this.campos = campos;
  }
}

function urlBase() {
  return (process.env.SOCIOS_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
}

async function llamar(metodo, ruta, { cuerpo, modificadoPor, consulta } = {}) {
  const llave = process.env.SOCIOS_API_KEY;
  if (!llave) {
    throw new SociosApiError(503, 'Falta configurar SOCIOS_API_KEY en el servidor.');
  }

  let url = `${urlBase()}${ruta}`;
  if (consulta) {
    const parametros = new URLSearchParams();
    Object.entries(consulta).forEach(([clave, valor]) => {
      if (valor !== undefined && valor !== null && valor !== '') parametros.set(clave, valor);
    });
    const texto = parametros.toString();
    if (texto) url += `?${texto}`;
  }

  const headers = { 'X-API-Key': llave, Accept: 'application/json' };
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
  // Los headers HTTP solo aceptan ciertos caracteres: se codifica por si el correo trae algo raro.
  if (modificadoPor) headers['X-Modificado-Por'] = encodeURIComponent(modificadoPor).slice(0, 300);

  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIEMPO_LIMITE_MS);

  let respuesta;
  try {
    respuesta = await fetch(url, {
      method: metodo,
      headers,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
      signal: control.signal,
    });
  } catch (error) {
    console.error(`[socios] No se pudo llegar a la API de Python (${urlBase()}):`, error.message);
    throw new SociosApiError(
      503,
      'El servicio de socios no está disponible en este momento. Intenta de nuevo en un rato.'
    );
  } finally {
    clearTimeout(temporizador);
  }

  if (respuesta.status === 204) return null;

  const datos = await respuesta.json().catch(() => null);

  if (respuesta.ok) return datos;

  if (respuesta.status === 401) {
    console.error('[socios] La API de Python rechazo la llave: SOCIOS_API_KEY no coincide en los dos lados.');
    throw new SociosApiError(502, 'El servicio de socios rechazó la conexión (la llave no coincide).');
  }

  const mensaje = (datos && datos.mensaje) || 'El servicio de socios respondió con un error.';
  // 422 de Python = datos invalidos: en el resto del proyecto eso es un 400.
  const status = respuesta.status === 422 ? 400 : respuesta.status >= 500 ? 502 : respuesta.status;
  throw new SociosApiError(status, mensaje, datos && datos.campos);
}

module.exports = { SociosApiError, llamar };
