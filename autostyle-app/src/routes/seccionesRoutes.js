/**
 * CAPA DE SERVICIOS (API) - /api/secciones (publico, solo lectura)
 */

const express = require('express');
const seccionesService = require('../services/seccionesService');

const router = express.Router();

// GET /api/secciones -> el menu del sitio publico, armado desde la BD (H#14)
router.get('/', async (req, res, next) => {
  try {
    const secciones = await seccionesService.listarVisibles();
    res.json(secciones);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
