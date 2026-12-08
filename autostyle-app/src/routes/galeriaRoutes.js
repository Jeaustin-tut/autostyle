/**
 * CAPA DE SERVICIOS (API) - /api/galeria
 */

const express = require('express');
const galeriaService = require('../services/galeriaService');

const router = express.Router();

// GET /api/galeria            -> todas las fotos activas
// GET /api/galeria?servicioId=3 -> solo las fotos de ese servicio (H#2)
router.get('/', async (req, res, next) => {
  try {
    const fotos = await galeriaService.listar(req.query.servicioId);
    res.json(fotos);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
