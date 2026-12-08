/**
 * CAPA DE SERVICIOS (API) - /api/admin/auth
 */

const express = require('express');
const authService = require('../services/authService');
const ValidationError = require('../services/ValidationError');
const verificarToken = require('../middleware/auth');
const { limitadorLogin } = require('../middleware/limitadores');

const router = express.Router();

// H8: todo este archivo es login/clave/MFA, lo mas sensible a fuerza
// bruta - un limite de peticiones por IP mas estricto que el general.
router.use(limitadorLogin);

function manejarError(error, res, next) {
  if (error instanceof ValidationError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

// POST /api/admin/auth/login -> revisa correo/clave y devuelve el token
// (H#13). Desde H3, tambien puede devolver { claveVencida: true,
// tokenTemporal } en vez del token normal, si ya toca cambiar la clave.
router.post('/login', async (req, res, next) => {
  try {
    const resultado = await authService.login(req.body || {});
    res.status(200).json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// PUT /api/admin/auth/clave -> cambiar la clave estando logueado
// (manda la clave actual + la nueva). Protegido: hay que estar logueado.
router.put('/clave', verificarToken, async (req, res, next) => {
  try {
    const { claveActual, claveNueva } = req.body || {};
    const resultado = await authService.cambiarClave(req.usuario.UsuarioID, claveActual, claveNueva);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// PUT /api/admin/auth/clave-vencida -> cuando el login dijo
// claveVencida:true, se manda el tokenTemporal + la clave nueva aqui
// (NO requiere Authorization: el token temporal mismo es la prueba).
router.put('/clave-vencida', async (req, res, next) => {
  try {
    const { tokenTemporal, claveNueva } = req.body || {};
    const resultado = await authService.cambiarClaveVencida(tokenTemporal, claveNueva);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/admin/auth/mfa-confirmar -> segundo paso del login (H#4):
// se manda el mfaToken (que dio /login) + el codigo de 6 digitos que
// llego al correo. Si coincide, aqui si se entrega el token real de
// sesion. NO requiere Authorization: el mfaToken es la prueba.
router.post('/mfa-confirmar', async (req, res, next) => {
  try {
    const { mfaToken, codigo } = req.body || {};
    const resultado = await authService.confirmarMfa(mfaToken, codigo);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/admin/auth/mfa-reenviar -> por si el codigo de 2 min se
// vencio o no llego, genera y manda uno nuevo (mismo mfaToken).
router.post('/mfa-reenviar', async (req, res, next) => {
  try {
    const { mfaToken } = req.body || {};
    const resultado = await authService.reenviarMfa(mfaToken);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// ---------- HU5: Google Authenticator / TOTP opcional por cuenta ----------

// POST /api/admin/auth/totp-confirmar-login -> segundo paso del login
// cuando la cuenta tiene TOTP activado (en vez de mfa-confirmar): se
// manda el totpToken (que dio /login) + el codigo de 6 digitos que
// muestra la app en ese momento. NO requiere Authorization: el
// totpToken es la prueba.
router.post('/totp-confirmar-login', async (req, res, next) => {
  try {
    const { totpToken, codigo } = req.body || {};
    const resultado = await authService.confirmarTotpLogin(totpToken, codigo);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/admin/auth/totp-iniciar -> desde Seguridad, ya logueado:
// genera un secreto nuevo y devuelve el QR para escanear con la app.
// Todavia NO activa nada (ver totp-confirmar-activacion).
router.post('/totp-iniciar', verificarToken, async (req, res, next) => {
  try {
    const resultado = await authService.iniciarActivacionTotp(req.usuario.UsuarioID);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// POST /api/admin/auth/totp-confirmar-activacion -> manda el primer
// codigo que dio la app para confirmar que quedo bien configurada.
// Si coincide, TOTP queda activado de verdad.
router.post('/totp-confirmar-activacion', verificarToken, async (req, res, next) => {
  try {
    const { codigo } = req.body || {};
    const resultado = await authService.confirmarActivacionTotp(req.usuario.UsuarioID, codigo);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// PUT /api/admin/auth/totp-desactivar -> apaga TOTP (pide la clave
// actual, no solo estar logueado, porque es un cambio de seguridad
// sensible). Vuelve el login de esta cuenta al codigo por correo.
router.put('/totp-desactivar', verificarToken, async (req, res, next) => {
  try {
    const { claveActual } = req.body || {};
    const resultado = await authService.desactivarTotp(req.usuario.UsuarioID, claveActual);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
