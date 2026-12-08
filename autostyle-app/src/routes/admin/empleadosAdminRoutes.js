/**
 * CAPA DE SERVICIOS (API) - /api/admin/empleados (protegido, H#18)
 * ---------------------------------------------------------------
 * H6: un Empleado solo puede VER la lista (la necesita para asignar
 * quien atiende una cita), pero crear/editar empleados queda
 * exclusivo para el Rol "Dueño".
 */

const express = require('express');
const empleadosService = require('../../services/empleadosService');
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

// GET /api/admin/empleados            -> todos (panel)
// GET /api/admin/empleados?activos=1  -> solo activos (para elegir en el formulario de citas)
router.get('/', async (req, res, next) => {
  try {
    if (req.query.activos) {
      return res.json(await empleadosService.listarActivos());
    }
    res.json(await empleadosService.listarTodos());
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await empleadosService.crear(req.body || {}));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    res.json(await empleadosService.actualizar(Number(req.params.id), req.body || {}));
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
