/**
 * CAPA DE SERVICIOS (API) - /api/admin/facturas (protegido, H#20)
 * ---------------------------------------------------------------
 * H6: exclusivo para el Rol "Dueño" (informacion de pagos/dinero).
 */

const express = require('express');
const facturasService = require('../../services/facturasService');
const ValidationError = require('../../services/ValidationError');
const soloDueno = require('../../middleware/soloDueno');

const router = express.Router();

router.use(soloDueno);

router.get('/', async (req, res, next) => {
  try {
    res.json(await facturasService.listarTodas());
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/facturas  { "citaId": 1, "metodoPago": "Tarjeta" }
router.post('/', async (req, res, next) => {
  try {
    const { citaId, metodoPago } = req.body || {};
    const factura = await facturasService.generar(Number(citaId), metodoPago, req.usuario.Correo);
    res.status(201).json(factura);
  } catch (error) {
    if (error instanceof ValidationError) {
      return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
    }
    next(error);
  }
});

router.put('/:id/pagar', async (req, res, next) => {
  try {
    res.json(await facturasService.marcarPagada(Number(req.params.id), req.usuario.Correo));
  } catch (error) {
    if (error instanceof ValidationError) {
      return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
    }
    next(error);
  }
});

module.exports = router;
