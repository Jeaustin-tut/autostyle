/**
 * CAPA DE SERVICIOS (API) - /api/recuperar (H3)
 * ---------------------------------------------------------------
 * Flujo unico de "olvidé mi clave" para dueño y cliente a la vez
 * (ver src/services/recuperacionService.js). Las dos rutas son
 * publicas: nadie ha iniciado sesion todavia, por eso no llevan
 * verificarToken ni verificarTokenCliente.
 */

const express = require('express');
const recuperacionService = require('../services/recuperacionService');
const ValidationError = require('../services/ValidationError');
const { limitadorRecuperacion } = require('../middleware/limitadores');

const router = express.Router();

// H8: solicitar/confirmar un codigo es sensible a fuerza bruta, un
// limite de peticiones por IP mas estricto que el general.
router.use(limitadorRecuperacion);

function manejarError(error, res, next) {
  if (error instanceof ValidationError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

// POST /api/recuperar/solicitar -> manda el codigo al correo (si existe
// la cuenta). Siempre responde lo mismo, exista o no el correo.
router.post('/solicitar', async (req, res, next) => {
  try {
    const resultado = await recuperacionService.solicitar((req.body || {}).correo);
    res.status(200).json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/recuperar/confirmar -> valida el codigo y pone la clave
// nueva. Devuelve { tipo, token, usuario } o { tipo, token, cliente },
// osea que deja la sesion iniciada de una vez.
router.post('/confirmar', async (req, res, next) => {
  try {
    const { correo, codigo, claveNueva } = req.body || {};
    const resultado = await recuperacionService.confirmar(correo, codigo, claveNueva);
    res.status(200).json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
