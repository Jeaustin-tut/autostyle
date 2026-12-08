/**
 * CAPA DE SERVICIOS (API) - /api/tse (consulta de identidad al TSE simulado)
 * ---------------------------------------------------------------
 * Publico: lo usa el formulario "Crear cuenta" antes de tener sesion.
 * El navegador nunca habla directo con el TSE; le pregunta a esta ruta y
 * Node (src/data/tseClient.js) le pregunta al TSE con la llave secreta.
 *
 *   POST /api/tse/consultar   { tipo: "nacional"|"extranjero", identificacion }
 *
 * Respuestas:
 *   200  { encontrada: true, nombre, primerApellido, segundoApellido, nombreCompleto }
 *   400  datos mal puestos             { encontrada: false, mensaje, campos }
 *   404  el TSE no tiene esa persona   { encontrada: false, mensaje }
 *   502 / 503  el TSE no esta disponible { encontrada: false, mensaje }
 * (en los dos ultimos casos el formulario deja escribir el nombre a mano)
 */

const express = require('express');
const rateLimit = require('express-rate-limit');
const tseService = require('../services/tseService');

const router = express.Router();

// Evita que alguien use esto para recorrer identificaciones: 30 consultas por IP cada 15 minutos.
router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { encontrada: false, mensaje: 'Demasiadas consultas desde esta conexión. Espera unos minutos o escribe tu nombre manualmente.' },
  })
);

router.post('/consultar', async (req, res, next) => {
  try {
    const persona = await tseService.consultar(req.body || {});
    res.set('Cache-Control', 'no-store');
    res.json(persona);
  } catch (error) {
    if (error instanceof tseService.TseError) {
      return res.status(error.status).json({ encontrada: false, mensaje: error.message, campos: error.campos });
    }
    next(error);
  }
});

module.exports = router;
