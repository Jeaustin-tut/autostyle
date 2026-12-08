/**
 * CAPA DE SERVICIOS (API) - /api/admin/servicios (protegido, H#13)
 */

const express = require('express');
const serviciosService = require('../../services/serviciosService');
const ValidationError = require('../../services/ValidationError');

const router = express.Router();

function manejarError(error, res, next) {
  if (error instanceof ValidationError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

router.get('/', async (req, res, next) => {
  try {
    res.json(await serviciosService.listarTodos());
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await serviciosService.crear(req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    res.json(await serviciosService.actualizar(Number(req.params.id), req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

// No hay DELETE de verdad: "borrar" un servicio es desactivarlo (ver repo).
router.delete('/:id', async (req, res, next) => {
  try {
    await serviciosService.desactivar(Number(req.params.id), req.usuario.Correo);
    res.status(204).send();
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
