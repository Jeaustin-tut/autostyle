/**
 * CAPA DE SERVICIOS (API) - /api/cotizaciones
 */

const express = require('express');
const cotizacionesService = require('../services/cotizacionesService');
const ValidationError = require('../services/ValidationError');

const router = express.Router();

// POST /api/cotizaciones -> guarda el formulario de contacto (H#4, H#5)
// Responde con el CotizacionID para la pantalla de confirmacion (H#6).
router.post('/', async (req, res, next) => {
  try {
    const creada = await cotizacionesService.crear(req.body || {});
    res.status(201).json(creada);
  } catch (error) {
    if (error instanceof ValidationError) {
      // 400 = "la peticion esta mal", junto con el detalle por campo (H#11)
      return res.status(400).json({ mensaje: error.message, campos: error.campos });
    }
    next(error);
  }
});

module.exports = router;
