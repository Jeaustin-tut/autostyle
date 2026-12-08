

const express = require('express');
const seccionesService = require('../../services/seccionesService');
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
    res.json(await seccionesService.listarTodas());
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await seccionesService.crear(req.body || {}));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const actualizada = await seccionesService.actualizar(Number(req.params.id), req.body || {});
    res.json(actualizada);
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await seccionesService.eliminar(Number(req.params.id));
    res.status(204).send();
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
