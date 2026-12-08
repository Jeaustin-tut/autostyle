/**
 * CAPA DE SERVICIOS - TOTP / Google Authenticator opcional por cuenta (HU5)
 * ---------------------------------------------------------------
 */

const { generateSecret, generateURI, verify } = require('otplib');
const QRCode = require('qrcode');

const EMISOR = 'AutoStyle Detailing';

const TOLERANCIA_SEGUNDOS = 30;

// Genera un secreto nuevo en base32, listo para guardarse como
// "pendiente" hasta que se confirme con el primer codigo.
function generarSecreto() {
  return generateSecret();
}

// Arma la URL otpauth:// (la que codifica el QR) y la convierte en una
// imagen PNG en base64 que el frontend puede mostrar directo.
async function generarQr(correo, secreto) {
  const uri = generateURI({ issuer: EMISOR, label: correo, secret: secreto });
  return QRCode.toDataURL(uri);
}

// Revisa si el codigo de 6 digitos que escribio la persona coincide
// con el que la app deberia estar mostrando ahora (con la tolerancia
// de arriba). Nunca truena: cualquier entrada rara simplemente no
// coincide. Es ASYNC - hay que usar "await totpService.verificarCodigo(...)".
async function verificarCodigo(codigo, secreto) {
  if (!codigo || !secreto) return false;
  try {
    const resultado = await verify({ secret: secreto, token: String(codigo).trim(), epochTolerance: TOLERANCIA_SEGUNDOS });
    return resultado.valid;
  } catch (error) {
    return false;
  }
}

module.exports = { generarSecreto, generarQr, verificarCodigo };
