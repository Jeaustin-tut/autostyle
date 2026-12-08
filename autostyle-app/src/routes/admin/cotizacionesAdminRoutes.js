/**
 * CAPA DE SERVICIOS (API) - /api/admin/cotizaciones (protegido, H#15)
 * ---------------------------------------------------------------
 * H6: exclusivo para el Rol "Dueño".
 */

const express = require('express');
const cotizacionesService = require('../../services/cotizacionesService');
const ValidationError = require('../../services/ValidationError');
const soloDueno = require('../../middleware/soloDueno');

const router = express.Router();

router.use(soloDueno);

router.get('/', async (req, res, next) => {
  try {
    res.json(await cotizacionesService.listarTodas());
  } catch (error) {
    next(error);
  }
});

// PUT /api/admin/cotizaciones/:id/estado  { "estado": "Contactado" }
router.put('/:id/estado', async (req, res, next) => {
  try {
    const actualizada = await cotizacionesService.cambiarEstado(Number(req.params.id), (req.body || {}).estado);
    res.json(actualizada);
  } catch (error) {
    if (error instanceof ValidationError) {
      return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
    }
    next(error);
  }
});

module.exports = router;
