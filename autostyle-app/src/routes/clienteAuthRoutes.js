/**
 * CAPA DE SERVICIOS (API) - /api/clientes/auth (H#21)
 */

const express = require('express');
const clienteAuthService = require('../services/clienteAuthService');
const ValidationError = require('../services/ValidationError');
const verificarTokenCliente = require('../middleware/clienteAuth');
const { limitadorLogin } = require('../middleware/limitadores');

const router = express.Router();

// H8: todo este archivo es registro/login/clave/MFA, lo mas sensible
// a fuerza bruta - un limite de peticiones por IP mas estricto que el
// general.
router.use(limitadorLogin);

function manejarError(error, res, next) {
  if (error instanceof ValidationError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

// POST /api/clientes/auth/registro -> crea la cuenta y devuelve el token
router.post('/registro', async (req, res, next) => {
  try {
    const resultado = await clienteAuthService.registro(req.body || {});
    res.status(201).json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/clientes/auth/login -> revisa correo/clave y devuelve el token.
// Desde H3, tambien puede devolver { claveVencida: true, tokenTemporal }
// en vez del token normal, si ya toca cambiar la clave.
router.post('/login', async (req, res, next) => {
  try {
    const resultado = await clienteAuthService.login(req.body || {});
    res.status(200).json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// PUT /api/clientes/auth/clave -> cambiar la clave estando logueado.
router.put('/clave', verificarTokenCliente, async (req, res, next) => {
  try {
    const { claveActual, claveNueva } = req.body || {};
    const resultado = await clienteAuthService.cambiarClave(req.cliente.ClienteID, claveActual, claveNueva);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// PUT /api/clientes/auth/clave-vencida -> cuando el login dijo
// claveVencida:true (NO requiere Authorization: el token temporal es
// la prueba de identidad).
router.put('/clave-vencida', async (req, res, next) => {
  try {
    const { tokenTemporal, claveNueva } = req.body || {};
    const resultado = await clienteAuthService.cambiarClaveVencida(tokenTemporal, claveNueva);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/clientes/auth/mfa-confirmar -> segundo paso del login (H#4):
// se manda el mfaToken (que dio /login) + el codigo de 6 digitos que
// llego al correo. Si coincide, aqui si se entrega el token real de
// sesion. NO requiere Authorization: el mfaToken es la prueba.
router.post('/mfa-confirmar', async (req, res, next) => {
  try {
    const { mfaToken, codigo } = req.body || {};
    const resultado = await clienteAuthService.confirmarMfa(mfaToken, codigo);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/clientes/auth/mfa-reenviar -> por si el codigo de 2 min se
// vencio o no llego, genera y manda uno nuevo (mismo mfaToken).
router.post('/mfa-reenviar', async (req, res, next) => {
  try {
    const { mfaToken } = req.body || {};
    const resultado = await clienteAuthService.reenviarMfa(mfaToken);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// ---------- HU5: Google Authenticator / TOTP opcional por cuenta ----------

// POST /api/clientes/auth/totp-confirmar-login -> segundo paso del
// login cuando la cuenta tiene TOTP activado (en vez de mfa-confirmar).
// NO requiere Authorization: el totpToken es la prueba.
router.post('/totp-confirmar-login', async (req, res, next) => {
  try {
    const { totpToken, codigo } = req.body || {};
    const resultado = await clienteAuthService.confirmarTotpLogin(totpToken, codigo);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/clientes/auth/totp-iniciar -> desde Seguridad, ya logueado:
// genera un secreto nuevo y devuelve el QR para escanear con la app.
router.post('/totp-iniciar', verificarTokenCliente, async (req, res, next) => {
  try {
    const resultado = await clienteAuthService.iniciarActivacionTotp(req.cliente.ClienteID);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/clientes/auth/totp-confirmar-activacion -> confirma con el
// primer codigo que dio la app. Si coincide, TOTP queda activado.
router.post('/totp-confirmar-activacion', verificarTokenCliente, async (req, res, next) => {
  try {
    const { codigo } = req.body || {};
    const resultado = await clienteAuthService.confirmarActivacionTotp(req.cliente.ClienteID, codigo);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// PUT /api/clientes/auth/totp-desactivar -> apaga TOTP (pide la clave
// actual). Vuelve el login de esta cuenta al codigo por correo.
router.put('/totp-desactivar', verificarTokenCliente, async (req, res, next) => {
  try {
    const { claveActual } = req.body || {};
    const resultado = await clienteAuthService.desactivarTotp(req.cliente.ClienteID, claveActual);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
