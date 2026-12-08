/**
 * CAPA DE SERVICIOS (API) - /api/tipo-cambio (dolar vs colon, del BCCR)
 * ---------------------------------------------------------------
 * Publico y de solo lectura: lo muestra el carrito del cotizador.
 *
 *   GET /api/tipo-cambio
 *   200  { compra, venta, fecha, origen, actualizado }
 *        origen = "bccr" (dato real) | "guardado" (ultimo real, el BCCR no respondio)
 *               | "referencia" (valor de ejemplo, aun sin consulta real)
 *
 * Siempre contesta 200: si el BCCR no esta disponible se usa el respaldo
 * (ver services/tipoCambioService.js) y "origen" avisa de que no es fresco.
 */

const express = require('express');
const rateLimit = require('express-rate-limit');
const tipoCambioService = require('../services/tipoCambioService');

const router = express.Router();

router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { mensaje: 'Demasiadas consultas desde esta conexión. Espera unos minutos.' },
  })
);

router.get('/', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await tipoCambioService.obtener());
  } catch (error) {
    next(error);
  }
});

module.exports = router;
