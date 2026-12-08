/**
 * CAPA DE SERVICIOS (API) - /api/clientes/vehiculos (protegido, H#22)
 * ---------------------------------------------------------------
 * "Mis vehiculos": cada cliente logueado administra solo los suyos.
 * Reusa vehiculosService (igual logica/reglas que usa el panel
 * admin), pero aqui el ClienteID SIEMPRE sale del token, nunca de
 * lo que mande el navegador, para que un cliente no pueda ver ni
 * tocar los vehiculos de otro cambiando un numero en la peticion.
 */

const express = require('express');
const vehiculosService = require('../services/vehiculosService');
const vehiculosRepository = require('../data/vehiculosRepository');
const ValidationError = require('../services/ValidationError');

const router = express.Router();

function manejarError(error, res, next) {
  if (error instanceof ValidationError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

// GET /api/clientes/vehiculos -> solo los del cliente logueado
router.get('/', async (req, res, next) => {
  try {
    res.json(await vehiculosService.listarPorCliente(req.cliente.ClienteID));
  } catch (error) {
    next(error);
  }
});

// POST /api/clientes/vehiculos -> agrega un vehiculo propio
router.post('/', async (req, res, next) => {
  try {
    const datos = { ...(req.body || {}), clienteId: req.cliente.ClienteID };
    res.status(201).json(await vehiculosService.crear(datos, req.cliente.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

// DELETE /api/clientes/vehiculos/:id -> solo si es dueño de ese vehiculo
router.delete('/:id', async (req, res, next) => {
  try {
    const vehiculoId = Number(req.params.id);
    const vehiculo = await vehiculosRepository.obtenerPorId(vehiculoId);
    if (!vehiculo || vehiculo.ClienteID !== req.cliente.ClienteID) {
      return res.status(404).json({ mensaje: 'Ese vehiculo no existe.' });
    }
    await vehiculosService.eliminar(vehiculoId, req.cliente.Correo);
    res.status(204).send();
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
