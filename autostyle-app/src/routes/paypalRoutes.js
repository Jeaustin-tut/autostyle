/**
 * CAPA DE SERVICIOS (API) - /api/pagos/paypal (pago con PayPal)
 * ---------------------------------------------------------------
 *   POST /api/pagos/paypal/iniciar   { codigo }       -> { urlPayPal, ... }  el sitio manda al cliente a urlPayPal
 *   GET  /api/pagos/paypal/retorno   ?ref=...         <- PayPal regresa aqui al cliente tras aprobar: se cobra y se
 *                                                        redirige al sitio:  /?paypal=ok|cancelado|rechazado|pendiente|error&ref=...
 *   GET  /api/pagos/paypal/cancelado ?ref=...         <- PayPal regresa aqui si el cliente cancela
 *   GET  /api/pagos/paypal/estado    ?ref=...         -> comprobante / estado del intento (para pintar la pantalla)
 *
 * Los dos GET que reciben a PayPal siempre terminan en una redireccion al sitio;
 * la direccion de destino se arma solo con valores fijos y la referencia ya validada.
 */

const express = require('express');
const rateLimit = require('express-rate-limit');
const paypalService = require('../services/paypalService');
const { PagoError } = require('../services/pagosService');

const router = express.Router();

const limitador = (max, mensaje) =>
  rateLimit({ windowMs: 15 * 60 * 1000, max, standardHeaders: true, legacyHeaders: false, message: { mensaje } });

function destino(resultado) {
  const ref = resultado.ref ? `&ref=${resultado.ref}` : '';
  return `/?paypal=${resultado.resultado}${ref}`;
}

router.post('/iniciar', limitador(20, 'Demasiados intentos de pago desde esta conexión. Espera unos minutos.'), async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await paypalService.iniciar(req.body || {}));
  } catch (error) {
    if (error instanceof PagoError) return res.status(error.status).json({ mensaje: error.message, campos: error.campos });
    next(error);
  }
});

router.get('/retorno', limitador(60, 'Demasiadas solicitudes.'), async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.redirect(302, destino(await paypalService.retorno(req.query.ref)));
  } catch (error) {
    next(error);
  }
});

router.get('/cancelado', limitador(60, 'Demasiadas solicitudes.'), async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.redirect(302, destino(await paypalService.cancelar(req.query.ref)));
  } catch (error) {
    next(error);
  }
});

router.get('/estado', limitador(120, 'Demasiadas solicitudes.'), async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await paypalService.consultarEstado(req.query.ref));
  } catch (error) {
    if (error instanceof PagoError) return res.status(error.status).json({ mensaje: error.message });
    next(error);
  }
});

module.exports = router;
