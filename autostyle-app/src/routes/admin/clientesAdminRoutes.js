/**
 * CAPA DE SERVICIOS (API) - /api/admin/clientes (protegido, H#16)
 * ---------------------------------------------------------------
 * H6: un Empleado solo puede VER la lista (la necesita para armar
 * una cita), pero crear/editar/eliminar clientes queda exclusivo
 * para el Rol "Dueño".
 */

const express = require('express');
const clientesService = require('../../services/clientesService');
const ValidationError = require('../../services/ValidationError');
const soloLecturaParaEmpleado = require('../../middleware/soloLecturaParaEmpleado');

const router = express.Router();

router.use(soloLecturaParaEmpleado);

function manejarError(error, res, next) {
  if (error instanceof ValidationError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

router.get('/', async (req, res, next) => {
  try {
    res.json(await clientesService.listarTodos());
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await clientesService.crear(req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    res.json(await clientesService.actualizar(Number(req.params.id), req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await clientesService.eliminar(Number(req.params.id), req.usuario.Correo);
    res.status(204).send();
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
