/**
 * CAPA DE SERVICIOS (API) - /api/admin/citas (protegido, H#18, H#19)
 */

const express = require('express');
const citasService = require('../../services/citasService');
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
    res.json(await citasService.listarTodas());
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await citasService.crear(req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    res.json(await citasService.actualizar(Number(req.params.id), req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

// PUT /api/admin/citas/:id/estado  { "estado": "En proceso" }
router.put('/:id/estado', async (req, res, next) => {
  try {
    res.json(await citasService.cambiarEstado(Number(req.params.id), (req.body || {}).estado, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

// --- CitaDetalle (H#19): los servicios hechos en esta cita ---

router.get('/:id/detalle', async (req, res, next) => {
  try {
    res.json(await citasService.listarDetalle(Number(req.params.id)));
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/admin/citas/:id/detalle  { "servicioId": 3 }
router.post('/:id/detalle', async (req, res, next) => {
  try {
    const detalle = await citasService.agregarServicio(Number(req.params.id), Number((req.body || {}).servicioId));
    res.status(201).json(detalle);
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.delete('/:id/detalle/:detalleId', async (req, res, next) => {
  try {
    await citasService.quitarServicio(Number(req.params.detalleId));
    res.status(204).send();
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
