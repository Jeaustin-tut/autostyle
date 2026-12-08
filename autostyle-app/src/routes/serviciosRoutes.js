/**
 * CAPA DE SERVICIOS (API) - /api/servicios
 * ---------------------------------------------------------------
 */

const express = require('express');
const serviciosService = require('../services/serviciosService');

const router = express.Router();

// GET /api/servicios -> lista de servicios activos (H#1)
router.get('/', async (req, res, next) => {
  try {
    const servicios = await serviciosService.listarActivos();
    res.json(servicios);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
