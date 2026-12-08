/**
 * API DEL TSE SIMULADO -
 * --------------------------------------------------------------- */

const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const reglas = require('./reglas');

function llavesIguales(recibida, esperada) {
  if (typeof recibida !== 'string' || recibida.length === 0) return false;
  const a = crypto.createHash('sha256').update(recibida).digest();
  const b = crypto.createHash('sha256').update(esperada).digest();
  return crypto.timingSafeEqual(a, b);
}

function formatearFecha(valor) {
  if (!valor) return null;
  const fecha = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString().slice(0, 10);
}

function crearApp(repositorio, { llave = process.env.TSE_API_KEY || 'autostyle-tse-demo-2026', limitePorMinuto = 60 } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2kb' }));

  app.get('/salud', async (req, res) => {
    try {
      await repositorio.probarConexion();
      res.json({ estado: 'ok', servicio: 'TSE simulado', baseDeDatos: 'conectada' });
    } catch (error) {
      console.error('[tse] /salud: sin conexion a la base:', error.message);
      res.status(503).json({ estado: 'error', servicio: 'TSE simulado', baseDeDatos: 'sin conexión' });
    }
  });

  const api = express.Router();

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!llavesIguales(req.get('X-API-Key'), llave)) {
      return res.status(401).json({ mensaje: 'Llave de API inválida o ausente (encabezado X-API-Key).' });
    }
    next();
  });

  api.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: limitePorMinuto,
      standardHeaders: true,
      legacyHeaders: false,
      message: { mensaje: 'Demasiadas consultas. Espera un momento.' },
    })
  );

  api.post('/personas/consultar', async (req, res) => {
    const validacion = reglas.validarConsulta(req.body);
    if (!validacion.ok) {
      return res.status(400).json({ mensaje: 'Datos inválidos', campos: validacion.campos });
    }

    const { tipo, identificacion } = validacion;
    let persona;
    try {
      persona = await repositorio.buscar(tipo, identificacion);
    } catch (error) {
      console.error('[tse] No se pudo consultar la base TSE_Simulado:', error.message);
      return res.status(503).json({ mensaje: 'El TSE no puede consultar su base de datos en este momento.' });
    }

    await repositorio.registrarConsulta(tipo, reglas.enmascarar(identificacion), !!persona);

    if (!persona) {
      return res.status(404).json({ encontrada: false, mensaje: 'No hay una persona registrada con esa identificación.' });
    }

    res.json({
      encontrada: true,
      persona: {
        tipo: persona.Tipo,
        identificacion: persona.Identificacion,
        nombre: persona.Nombre,
        primerApellido: persona.PrimerApellido,
        segundoApellido: persona.SegundoApellido || null,
        nombreCompleto: reglas.nombreCompleto(persona),
        fechaNacimiento: formatearFecha(persona.FechaNacimiento),
        nacionalidad: persona.Nacionalidad,
      },
    });
  });

  app.use('/api', api);

  app.use((req, res) => res.status(404).json({ mensaje: 'Ruta no encontrada.' }));

  // JSON mal formado u otro error inesperado
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (error.type === 'entity.parse.failed' || error.status === 400) {
      return res.status(400).json({ mensaje: 'El cuerpo de la petición no es un JSON válido.' });
    }
    console.error('[tse] Error no controlado:', error.message);
    res.status(500).json({ mensaje: 'Ocurrió un error en el TSE.' });
  });

  return app;
}

module.exports = { crearApp };
