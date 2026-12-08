/**
 * CAPA DE SERVICIOS (API) - /api/pagos (pasarela de pagos)
 * ---------------------------------------------------------------
 * Publico: igual que el seguimiento, quien tiene el codigo del pedido
 * puede pagarlo (aunque sea invitado).
 *
 *   POST /api/pagos/tarjeta  { codigo, numero, vencimiento, cvv }
 *   POST /api/pagos/sinpe    { codigo, telefono }    (telefono de quien paga)
 *
 * Respuestas:
 *   200  pago aprobado          { aprobado: true, pago, pedido }
 *   402  el banco lo rechazo    { aprobado: false, codigo, mensaje }
 *   400  datos mal puestos      { aprobado: false, mensaje, campos }
 *   404 / 409  pedido no existe / no se puede pagar (todavia, ya pagado, cancelado)
 *   503  el banco no responde
 */

const express = require('express');
const rateLimit = require('express-rate-limit');
const pagosService = require('../services/pagosService');

const router = express.Router();

// Frena a quien pruebe numeros de tarjeta al azar: 30 intentos por IP cada 15 minutos.
router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { aprobado: false, mensaje: 'Demasiados intentos de pago desde esta conexión. Espera unos minutos e intenta de nuevo.' },
  })
);

function manejarError(error, res, next) {
  if (error instanceof pagosService.PagoError) {
    return res.status(error.status).json({ aprobado: false, mensaje: error.message, campos: error.campos });
  }
  next(error);
}

async function procesar(metodo, req, res, next) {
  try {
    const resultado = await pagosService.pagar(metodo, req.body || {});
    res.status(resultado.aprobado ? 200 : 402).json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
}

router.post('/tarjeta', (req, res, next) => procesar('tarjeta', req, res, next));
router.post('/sinpe', (req, res, next) => procesar('sinpe', req, res, next));

module.exports = router;
