/**
 * CAPA DE SERVICIOS (API) - /api/admin/vehiculos (protegido, H#17)
 * ---------------------------------------------------------------
 * H6: un Empleado solo puede VER la lista (la necesita para armar
 * una cita), pero crear/editar/eliminar vehiculos queda exclusivo
 * para el Rol "Dueño".
 */

const express = require('express');
const vehiculosService = require('../../services/vehiculosService');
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

// GET /api/admin/vehiculos            -> todos
// GET /api/admin/vehiculos?clienteId= -> solo los de un cliente (para el formulario de citas)
router.get('/', async (req, res, next) => {
  try {
    if (req.query.clienteId) {
      return res.json(await vehiculosService.listarPorCliente(Number(req.query.clienteId)));
    }
    res.json(await vehiculosService.listarTodos());
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await vehiculosService.crear(req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    res.json(await vehiculosService.actualizar(Number(req.params.id), req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await vehiculosService.eliminar(Number(req.params.id), req.usuario.Correo);
    res.status(204).send();
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
