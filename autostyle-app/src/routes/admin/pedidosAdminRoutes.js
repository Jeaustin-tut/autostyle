/**
 * CAPA DE SERVICIOS (API) - /api/admin/pedidos (protegido, H#22, H#23)
 * ---------------------------------------------------------------
 * H6: exclusivo para el Rol "Dueño".
 */

const express = require('express');
const pedidosService = require('../../services/pedidosService');
const ValidationError = require('../../services/ValidationError');
const soloDueno = require('../../middleware/soloDueno');

const router = express.Router();

router.use(soloDueno);

function manejarError(error, res, next) {
  if (error instanceof ValidationError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

router.get('/', async (req, res, next) => {
  try {
    res.json(await pedidosService.listarTodosAdmin());
  } catch (error) {
    next(error);
  }
});

router.get('/:id/detalle', async (req, res, next) => {
  try {
    res.json(await pedidosService.obtenerDetalleAdmin(Number(req.params.id)));
  } catch (error) {
    manejarError(error, res, next);
  }
});

// PUT /api/admin/pedidos/:id/estado  { "estado": "Reserva confirmada" }
router.put('/:id/estado', async (req, res, next) => {
  try {
    res.json(await pedidosService.cambiarEstado(Number(req.params.id), (req.body || {}).estado, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
