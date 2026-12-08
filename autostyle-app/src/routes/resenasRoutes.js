/**
 * CAPA DE SERVICIOS (API) - /api/resenas
 */

const express = require('express');
const resenasService = require('../services/resenasService');

const router = express.Router();

// GET /api/resenas -> reseñas aprobadas + promedio de calificacion (H#12)
router.get('/', async (req, res, next) => {
  try {
    const datos = await resenasService.listarConPromedio();
    res.json(datos);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
