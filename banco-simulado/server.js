/**
 * BANCO SIMULADO - AutoStyle Detailing

 */

const http = require('http');
const crypto = require('crypto');
const reglas = require('./reglas');

const PUERTO = Number(process.env.BANCO_PORT) || 4000;
const LLAVE_COMERCIO = process.env.BANCO_API_KEY || 'autostyle-comercio-demo-2026';
const TAMANO_MAXIMO_CUERPO = 10 * 1024;

// Libro de transacciones en memoria (se pierde al apagar el banco).
const transacciones = new Map();

function responder(res, estado, cuerpo) {
  const texto = JSON.stringify(cuerpo);
  res.writeHead(estado, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(texto),
    'Cache-Control': 'no-store',
  });
  res.end(texto);
}

function llaveValida(recibida) {
  if (typeof recibida !== 'string' || recibida.length === 0) return false;
  const a = crypto.createHash('sha256').update(recibida).digest();
  const b = crypto.createHash('sha256').update(LLAVE_COMERCIO).digest();
  return crypto.timingSafeEqual(a, b);
}

function leerJson(req) {
  return new Promise((resolve, reject) => {
    let tamano = 0;
    const partes = [];
    req.on('data', (parte) => {
      tamano += parte.length;
      if (tamano > TAMANO_MAXIMO_CUERPO) {
        reject({ estado: 413, mensaje: 'El cuerpo de la petición es demasiado grande.' });
        req.destroy();
        return;
      }
      partes.push(parte);
    });
    req.on('end', () => {
      if (partes.length === 0) return resolve({});
      try {
        const dato = JSON.parse(Buffer.concat(partes).toString('utf8'));
        if (dato === null || typeof dato !== 'object' || Array.isArray(dato)) {
          return reject({ estado: 400, mensaje: 'El cuerpo debe ser un objeto JSON.' });
        }
        resolve(dato);
      } catch (error) {
        reject({ estado: 400, mensaje: 'El cuerpo no es un JSON válido.' });
      }
    });
    req.on('error', () => reject({ estado: 400, mensaje: 'No se pudo leer la petición.' }));
  });
}

function registrar(transaccion) {
  transacciones.set(transaccion.referencia, transaccion);
  return transaccion;
}

// ---------- POST /api/pagos/tarjeta ----------
function pagarConTarjeta(cuerpo, res) {
  const { campos, marca, numeroLimpio } = reglas.validarTarjeta(cuerpo);
  const monto = reglas.validarMonto(cuerpo.monto);
  if (monto.error) campos.monto = monto.error;

  if (Object.keys(campos).length > 0) {
    return responder(res, 400, { aprobado: false, mensaje: 'Datos de tarjeta inválidos.', campos });
  }

  const ultimos4 = numeroLimpio.slice(-4);
  const rechazo = reglas.resultadoSimulado(numeroLimpio, false);
  const base = {
    tipo: 'Tarjeta',
    marca: marca.nombre,
    ultimos4,
    monto: monto.valor,
    moneda: 'CRC',
    descripcion: typeof cuerpo.descripcion === 'string' ? cuerpo.descripcion.slice(0, 120) : null,
    fecha: new Date().toISOString(),
  };

  if (rechazo) {
    const t = registrar({ ...base, referencia: reglas.generarReferencia('BNK'), estado: 'Rechazado', codigo: rechazo.codigo });
    console.log(`[banco] tarjeta ${t.marca} ****${t.ultimos4} ₡${t.monto} -> RECHAZADO (${rechazo.codigo}) ${t.referencia}`);
    return responder(res, 402, { aprobado: false, codigo: rechazo.codigo, mensaje: rechazo.mensaje, referencia: t.referencia });
  }

  const t = registrar({ ...base, referencia: reglas.generarReferencia('BNK'), estado: 'Aprobado' });
  console.log(`[banco] tarjeta ${t.marca} ****${t.ultimos4} ₡${t.monto} -> APROBADO ${t.referencia}`);
  return responder(res, 200, {
    aprobado: true,
    referencia: t.referencia,
    marca: t.marca,
    ultimos4: t.ultimos4,
    monto: t.monto,
    moneda: t.moneda,
    fecha: t.fecha,
    mensaje: 'Pago aprobado.',
  });
}

// ---------- POST /api/pagos/sinpe ----------
function pagarConSinpe(cuerpo, res) {
  const campos = {};
  const tel = reglas.validarTelefonoSinpe(cuerpo.telefono);
  if (tel.error) campos.telefono = tel.error;
  const monto = reglas.validarMonto(cuerpo.monto);
  if (monto.error) campos.monto = monto.error;

  if (Object.keys(campos).length > 0) {
    return responder(res, 400, { aprobado: false, mensaje: 'Datos de SINPE Móvil inválidos.', campos });
  }

  const ultimos4 = tel.telefono.slice(-4);
  const rechazo = reglas.resultadoSimulado(tel.telefono, true);
  const base = {
    tipo: 'SINPE Movil',
    marca: null,
    ultimos4,
    monto: monto.valor,
    moneda: 'CRC',
    descripcion: typeof cuerpo.descripcion === 'string' ? cuerpo.descripcion.slice(0, 120) : null,
    fecha: new Date().toISOString(),
  };

  if (rechazo) {
    const t = registrar({ ...base, referencia: reglas.generarReferencia('SNP'), estado: 'Rechazado', codigo: rechazo.codigo });
    console.log(`[banco] sinpe ****${t.ultimos4} ₡${t.monto} -> RECHAZADO (${rechazo.codigo}) ${t.referencia}`);
    return responder(res, 402, { aprobado: false, codigo: rechazo.codigo, mensaje: rechazo.mensaje, referencia: t.referencia });
  }

  const t = registrar({ ...base, referencia: reglas.generarReferencia('SNP'), estado: 'Aprobado' });
  console.log(`[banco] sinpe ****${t.ultimos4} ₡${t.monto} -> APROBADO ${t.referencia}`);
  return responder(res, 200, {
    aprobado: true,
    referencia: t.referencia,
    ultimos4: t.ultimos4,
    monto: t.monto,
    moneda: t.moneda,
    fecha: t.fecha,
    mensaje: 'Pago por SINPE Móvil aprobado.',
  });
}

// ---------- GET /api/pagos/:referencia ----------
function consultarReferencia(referencia, res) {
  const t = transacciones.get(referencia.toUpperCase());
  if (!t) return responder(res, 404, { mensaje: 'No existe una transacción con esa referencia.' });
  return responder(res, 200, t);
}

async function manejar(req, res) {
  const ruta = new URL(req.url, 'http://localhost').pathname.replace(/\/+$/, '') || '/';

  if (ruta === '/' && req.method === 'GET') {
    return responder(res, 200, {
      servicio: 'Banco simulado - AutoStyle',
      autenticacion: 'Header X-API-Key con la llave del comercio',
      metodos: ['POST /api/pagos/tarjeta', 'POST /api/pagos/sinpe', 'GET /api/pagos/{referencia}'],
    });
  }
  if (ruta === '/salud' && req.method === 'GET') {
    return responder(res, 200, { servicio: 'banco-simulado', estado: 'ok', transacciones: transacciones.size });
  }

  if (!ruta.startsWith('/api/pagos')) {
    return responder(res, 404, { mensaje: 'Ruta no encontrada.' });
  }

  // Todo lo que esta debajo de /api/pagos pide la llave del comercio.
  if (!llaveValida(req.headers['x-api-key'])) {
    return responder(res, 401, { mensaje: 'API key invalida o ausente.' });
  }

  if (ruta === '/api/pagos/tarjeta' || ruta === '/api/pagos/sinpe') {
    if (req.method !== 'POST') return responder(res, 405, { mensaje: 'Usa el método POST.' });
    const cuerpo = await leerJson(req);
    return ruta.endsWith('tarjeta') ? pagarConTarjeta(cuerpo, res) : pagarConSinpe(cuerpo, res);
  }

  const referencia = ruta.slice('/api/pagos/'.length);
  if (referencia && !referencia.includes('/')) {
    if (req.method !== 'GET') return responder(res, 405, { mensaje: 'Usa el método GET.' });
    return consultarReferencia(decodeURIComponent(referencia), res);
  }

  return responder(res, 404, { mensaje: 'Ruta no encontrada.' });
}

const servidor = http.createServer((req, res) => {
  manejar(req, res).catch((error) => {
    if (error && error.estado) return responder(res, error.estado, { mensaje: error.mensaje });
    console.error('[banco] Error no controlado:', error && error.message);
    return responder(res, 500, { mensaje: 'Ocurrió un error en el banco.' });
  });
});

if (require.main === module) {
  servidor.listen(PUERTO, () => {
    console.log(`Banco simulado corriendo en http://localhost:${PUERTO}`);
    console.log('Llave del comercio: la de BANCO_API_KEY (o la de demostración si no la cambiaste).');
  });
}

module.exports = { servidor, LLAVE_COMERCIO };
