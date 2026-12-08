/**
 * CAPA DE NEGOCIO - Autenticacion (H#13, reforzado con H3: bloqueo
 * por intentos fallidos, vigencia de la clave y cambio de clave).
 * ---------------------------------------------------------------
 * Revisa el correo y la clave contra la tabla Usuarios (la clave
 * nunca se guarda en texto plano, se compara con bcrypt) y, si todo
 * coincide, entrega un "token" (JWT) que la interfaz del panel debe
 * mandar en cada peticion protegida, en el header:
 *   Authorization: Bearer <token>
 * Ese token es lo que la capa de API revisa en src/middleware/auth.js
 * antes de dejar pasar a cualquier ruta de /api/admin/...
 *
 * H3 agrega dos cosas mas al login:
 *   - Si falla la clave varias veces seguidas, la cuenta se bloquea
 *     un rato (MAX_INTENTOS_FALLIDOS / MINUTOS_BLOQUEO en
 *     politicaClave.js).
 *   - Si la clave ya vencio (mas vieja que VIGENCIA_DIAS), el login
 *     NO entrega el token normal: entrega un token "temporal" que
 *     solo sirve para llamar a cambiarClaveVencida y poner una clave
 *     nueva antes de poder usar el panel.
 */

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const usuariosRepository = require('../data/usuariosRepository');
const ValidationError = require('./ValidationError');
const politicaClave = require('./politicaClave');
const emailService = require('./emailService');
const totpService = require('./totpService');

const JWT_SECRET = process.env.JWT_SECRET || 'autostyle-clave-secreta-desarrollo';
const DURACION_TOKEN = '8h';
const DURACION_TOKEN_TEMPORAL = '10m';
const DURACION_TOKEN_MFA = `${politicaClave.MFA_MINUTOS}m`;
const DURACION_TOKEN_TOTP = '10m';
const ALFABETO_MFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I, igual que el de recuperacion

function firmarTokenAcceso(usuario) {
  return jwt.sign({ UsuarioID: usuario.UsuarioID, Correo: usuario.Correo, Rol: usuario.Rol }, JWT_SECRET, { expiresIn: DURACION_TOKEN });
}

function firmarTokenTemporal(usuarioId) {
  return jwt.sign({ UsuarioID: usuarioId, tipo: 'CambioClaveVencida' }, JWT_SECRET, { expiresIn: DURACION_TOKEN_TEMPORAL });
}

function firmarTokenMfa(usuarioId) {
  return jwt.sign({ UsuarioID: usuarioId, tipo: 'MfaPendiente' }, JWT_SECRET, { expiresIn: DURACION_TOKEN_MFA });
}

function firmarTokenTotp(usuarioId) {
  return jwt.sign({ UsuarioID: usuarioId, tipo: 'TotpPendiente' }, JWT_SECRET, { expiresIn: DURACION_TOKEN_TOTP });
}

function datosPublicos(usuario) {
  return { UsuarioID: usuario.UsuarioID, Correo: usuario.Correo, Rol: usuario.Rol, TotpHabilitado: !!usuario.TotpHabilitado };
}

function credencialesInvalidas() {
  const error = new ValidationError({ credenciales: 'Correo o clave incorrectos.' });
  error.status = 401;
  return error;
}

function claveVencida(usuario) {
  if (!usuario.FechaCambioClave) return false;
  const limite = new Date(usuario.FechaCambioClave);
  limite.setDate(limite.getDate() + politicaClave.VIGENCIA_DIAS);
  return new Date() > limite;
}

async function algunaCoincide(claveNueva, hashes) {
  for (const hash of hashes) {
    // eslint-disable-next-line no-await-in-loop
    if (await bcrypt.compare(claveNueva, hash)) return true;
  }
  return false;
}

// Logica compartida por cambiarClave, cambiarClaveVencida Y la
// recuperacion por correo (recuperacionService.js la reutiliza):
// valida la politica + que no repita ninguna de las ultimas N, guarda
// la clave vieja en el historial, actualiza, y recorta el historial.
async function aplicarClaveNueva(usuario, claveNueva) {
  politicaClave.validarPoliticaClave(claveNueva, 'claveNueva');

  const mismaQueActual = await bcrypt.compare(claveNueva, usuario.ClaveHash);
  const historial = await usuariosRepository.obtenerHistorialClaves(usuario.UsuarioID, politicaClave.CLAVES_A_RECORDAR);
  if (mismaQueActual || (await algunaCoincide(claveNueva, historial))) {
    throw new ValidationError({ claveNueva: `No puedes repetir ninguna de tus últimas ${politicaClave.CLAVES_A_RECORDAR} claves.` });
  }

  await usuariosRepository.agregarHistorialClave(usuario.UsuarioID, usuario.ClaveHash);
  const claveHash = await bcrypt.hash(claveNueva, 10);
  await usuariosRepository.actualizarClave(usuario.UsuarioID, claveHash);
  await usuariosRepository.limpiarHistorialViejo(usuario.UsuarioID, politicaClave.CLAVES_A_RECORDAR);
}

// ---------- H#4: MFA por correo (obligatorio en TODO login normal) ----------

function generarCodigoMfa() {
  let codigo = '';
  for (let i = 0; i < 6; i += 1) {
    codigo += ALFABETO_MFA[Math.floor(Math.random() * ALFABETO_MFA.length)];
  }
  return codigo;
}

function tokenMfaInvalido() {
  const err = new ValidationError({ mfaToken: 'Tu sesión temporal para el código venció, inicia sesión de nuevo.' });
  err.status = 401;
  return err;
}

function codigoMfaInvalido() {
  return new ValidationError({ codigo: 'El código no es válido o ya venció. Pide uno nuevo.' });
}

function mfaCoincide(usuario, codigo) {
  if (!usuario.MfaCodigo || !usuario.MfaCodigoExpira) return false;
  if (usuario.MfaCodigo.toUpperCase() !== (codigo || '').trim().toUpperCase()) return false;
  return new Date(usuario.MfaCodigoExpira) > new Date();
}

// Genera+guarda+manda el codigo de MFA, y devuelve lo que la ruta debe
// responder: NO el token de sesion todavia, solo un token temporal que
// sirve para llamar a confirmarMfa/reenviarMfa (ver middleware/auth.js:
// cualquier token con "tipo" queda rechazado como sesion normal).
async function iniciarMfaPendiente(usuario) {
  const codigo = generarCodigoMfa();
  await usuariosRepository.guardarCodigoMfa(usuario.UsuarioID, codigo, politicaClave.MFA_MINUTOS);
  await emailService.enviarCorreo({
    para: usuario.Correo,
    asunto: 'Código para iniciar sesión - AutoStyle Detailing',
    texto: `Tu código para iniciar sesión es: ${codigo}\n\nEste código vence en ${politicaClave.MFA_MINUTOS} minutos. Si tú no intentaste iniciar sesión, cambia tu clave de inmediato.`,
    html: `<p>Tu código para iniciar sesión es:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px;">${codigo}</p><p>Este código vence en ${politicaClave.MFA_MINUTOS} minutos. Si tú no intentaste iniciar sesión, cambia tu clave de inmediato.</p>`,
  });
  return { mfaRequerido: true, mfaToken: firmarTokenMfa(usuario.UsuarioID) };
}

function decodificarTokenMfa(mfaToken) {
  let decodificado;
  try {
    decodificado = jwt.verify(mfaToken || '', JWT_SECRET);
  } catch (error) {
    throw tokenMfaInvalido();
  }
  if (decodificado.tipo !== 'MfaPendiente') throw tokenMfaInvalido();
  return decodificado;
}

async function confirmarMfa(mfaToken, codigo) {
  const decodificado = decodificarTokenMfa(mfaToken);
  const usuario = await usuariosRepository.obtenerPorId(decodificado.UsuarioID);
  if (!usuario) throw credencialesInvalidas();

  if (!mfaCoincide(usuario, codigo)) throw codigoMfaInvalido();

  await usuariosRepository.limpiarCodigoMfa(usuario.UsuarioID);
  return await emitirSesion(usuario);
}

// "¿No te llegó? Pedir otro código": reusa el mismo token (todavia no
// vencio, si ya vencio la persona simplemente tiene que iniciar sesion
// de nuevo) y manda un codigo nuevo.
async function reenviarMfa(mfaToken) {
  const decodificado = decodificarTokenMfa(mfaToken);
  const usuario = await usuariosRepository.obtenerPorId(decodificado.UsuarioID);
  if (!usuario) throw credencialesInvalidas();
  return iniciarMfaPendiente(usuario);
}

// ---------- HU5: Google Authenticator / TOTP opcional por cuenta ----------

function tokenTotpInvalido() {
  const err = new ValidationError({ totpToken: 'Tu sesión temporal para el código venció, inicia sesión de nuevo.' });
  err.status = 401;
  return err;
}

function codigoTotpInvalido() {
  return new ValidationError({ codigo: 'El código de la aplicación no es válido. Revisa que el celular tenga la hora correcta e intenta de nuevo.' });
}

function decodificarTokenTotp(totpToken) {
  let decodificado;
  try {
    decodificado = jwt.verify(totpToken || '', JWT_SECRET);
  } catch (error) {
    throw tokenTotpInvalido();
  }
  if (decodificado.tipo !== 'TotpPendiente') throw tokenTotpInvalido();
  return decodificado;
}

// Igual de idea que iniciarMfaPendiente, pero sin mandar nada por
// correo: el codigo ya lo genera la app del celular sola cada 30s, el
// backend solo tiene que decirle al frontend "pideme el codigo de la
// app" y darle un token temporal para probarlo (ver confirmarTotpLogin).
function iniciarTotpPendiente(usuario) {
  return { totpRequerido: true, totpToken: firmarTokenTotp(usuario.UsuarioID) };
}

// Segundo paso del login cuando la cuenta tiene TOTP activado (en vez
// de confirmarMfa, que es para el codigo por correo de HU4).
async function confirmarTotpLogin(totpToken, codigo) {
  const decodificado = decodificarTokenTotp(totpToken);
  const usuario = await usuariosRepository.obtenerPorId(decodificado.UsuarioID);
  if (!usuario || !usuario.TotpHabilitado) throw credencialesInvalidas();

  if (!(await totpService.verificarCodigo(codigo, usuario.TotpSecret))) throw codigoTotpInvalido();

  return await emitirSesion(usuario);
}

// Paso 1 de activar TOTP desde Seguridad: genera un secreto nuevo, lo
// guarda como "pendiente" (todavia no reemplaza ningun secreto activo)
// y devuelve el QR + el texto del secreto (por si no puede escanear el
// QR y prefiere escribirlo a mano en la app).
async function iniciarActivacionTotp(usuarioId) {
  const usuario = await usuariosRepository.obtenerPorId(usuarioId);
  if (!usuario) throw credencialesInvalidas();

  const secreto = totpService.generarSecreto();
  await usuariosRepository.guardarTotpPendiente(usuario.UsuarioID, secreto);
  const qr = await totpService.generarQr(usuario.Correo, secreto);

  return { qr, secreto };
}

// Paso 2: confirma la activacion probando el primer codigo que da la
// app contra el secreto pendiente. Si coincide, ESE secreto pasa a ser
// el de verdad y TotpHabilitado queda en 1.
async function confirmarActivacionTotp(usuarioId, codigo) {
  const usuario = await usuariosRepository.obtenerPorId(usuarioId);
  if (!usuario) throw credencialesInvalidas();

  if (!usuario.TotpSecretPendiente) {
    throw new ValidationError({ codigo: 'Primero genera el código QR desde Seguridad.' });
  }
  if (!(await totpService.verificarCodigo(codigo, usuario.TotpSecretPendiente))) {
    throw codigoTotpInvalido();
  }

  await usuariosRepository.activarTotp(usuario.UsuarioID);
  return { mensaje: 'Google Authenticator fue activado. Desde ahora se va a pedir el código de la app en cada inicio de sesión.' };
}

// Apagar TOTP: pide la clave actual (no solo estar logueado) porque es
// un cambio de seguridad sensible - vuelve la cuenta al login por
// correo de HU4.
async function desactivarTotp(usuarioId, claveActual) {
  const usuario = await usuariosRepository.obtenerPorId(usuarioId);
  if (!usuario) throw credencialesInvalidas();

  const coincide = await bcrypt.compare(claveActual || '', usuario.ClaveHash);
  if (!coincide) throw new ValidationError({ claveActual: 'La clave actual no es correcta.' });

  await usuariosRepository.desactivarTotp(usuario.UsuarioID);
  return { mensaje: 'Google Authenticator fue desactivado. Ahora el código para iniciar sesión vuelve a llegar por correo.' };
}

async function login(datos) {
  const correo = (datos.correo || '').trim().toLowerCase();
  const clave = datos.clave || '';

  const campos = {};
  if (!correo) campos.correo = 'El correo es obligatorio.';
  if (!clave) campos.clave = 'La clave es obligatoria.';
  if (Object.keys(campos).length > 0) {
    throw new ValidationError(campos);
  }

  const usuario = await usuariosRepository.obtenerPorCorreo(correo);

  // A proposito no decimos "el correo no existe" vs "la clave esta mal"
  // por separado: por seguridad, el mensaje es el mismo en ambos casos.
  if (!usuario) throw credencialesInvalidas();

  // H3: cuenta bloqueada temporalmente por demasiados intentos fallidos.
  if (usuario.BloqueadoHasta && new Date(usuario.BloqueadoHasta) > new Date()) {
    const minutosRestantes = Math.max(1, Math.ceil((new Date(usuario.BloqueadoHasta) - new Date()) / 60000));
    const error = new ValidationError({ credenciales: `Esta cuenta está bloqueada temporalmente por demasiados intentos fallidos. Intenta de nuevo en ${minutosRestantes} minuto(s), o recupera tu clave.` });
    error.status = 423;
    throw error;
  }

  const coincide = await bcrypt.compare(clave, usuario.ClaveHash);
  if (!coincide) {
    const intentos = await usuariosRepository.incrementarIntentosFallidos(usuario.UsuarioID);
    if (intentos >= politicaClave.MAX_INTENTOS_FALLIDOS) {
      await usuariosRepository.bloquearPorMinutos(usuario.UsuarioID, politicaClave.MINUTOS_BLOQUEO);
    }
    throw credencialesInvalidas();
  }

  // Clave correcta: limpia cualquier intento fallido anterior.
  await usuariosRepository.resetearIntentosFallidos(usuario.UsuarioID);

  // H2: vigencia de la clave. Si ya vencio, no se entrega el token de
  // acceso normal todavia: se entrega uno temporal que solo sirve
  // para poner una clave nueva (ver cambiarClaveVencida).
  if (claveVencida(usuario)) {
    return { claveVencida: true, tokenTemporal: firmarTokenTemporal(usuario.UsuarioID) };
  }

  // HU5: si esta cuenta activo Google Authenticator, el segundo factor
  // es el codigo de la app (confirmarTotpLogin) en vez del codigo por
  // correo de HU4 - nunca los dos a la vez.
  if (usuario.TotpHabilitado) {
    return iniciarTotpPendiente(usuario);
  }

  // H#4: MFA obligatorio en todo login normal. Todavia NO se entrega
  // el token de acceso: primero hay que confirmar el codigo que se
  // acaba de mandar al correo (ver confirmarMfa).
  return iniciarMfaPendiente(usuario);
}

// Cambiar la clave estando ya logueado (sabe su clave actual).
async function cambiarClave(usuarioId, claveActual, claveNueva) {
  const usuario = await usuariosRepository.obtenerPorId(usuarioId);
  if (!usuario) throw credencialesInvalidas();

  const coincide = await bcrypt.compare(claveActual || '', usuario.ClaveHash);
  if (!coincide) throw new ValidationError({ claveActual: 'La clave actual no es correcta.' });

  await aplicarClaveNueva(usuario, claveNueva);
  return { mensaje: 'Tu clave fue actualizada.' };
}

// Cambiar la clave cuando vencio: en vez de la clave actual, se
// prueba identidad con el token temporal que entrego el login.
async function cambiarClaveVencida(tokenTemporal, claveNueva) {
  let decodificado;
  try {
    decodificado = jwt.verify(tokenTemporal || '', JWT_SECRET);
  } catch (error) {
    const err = new ValidationError({ tokenTemporal: 'El tiempo para cambiar tu clave venció, inicia sesión de nuevo.' });
    err.status = 401;
    throw err;
  }
  if (decodificado.tipo !== 'CambioClaveVencida') {
    const err = new ValidationError({ tokenTemporal: 'Token inválido.' });
    err.status = 401;
    throw err;
  }

  const usuario = await usuariosRepository.obtenerPorId(decodificado.UsuarioID);
  if (!usuario) throw credencialesInvalidas();

  await aplicarClaveNueva(usuario, claveNueva);

  // Ya demostro ser quien es (vino de un login correcto) y ya puso una
  // clave que cumple la politica, no tiene sentido pedirle que vuelva a
  // escribir correo y clave. Pero ese login original NO paso por MFA/TOTP
  // (se desvio aqui por la clave vencida), asi que igual hay que
  // pedirlo antes de entregar la sesion de verdad (H#4: "siempre"),
  // respetando cual de los dos tiene activado esta cuenta (HU5).
  if (usuario.TotpHabilitado) {
    return iniciarTotpPendiente(usuario);
  }
  return iniciarMfaPendiente(usuario);
}

// Arma la respuesta de "sesion iniciada" (token + datos publicos) para
// un usuario ya resuelto. La usa este archivo y tambien
// recuperacionService.js, para no repetir la firma del token.
// H7: este es el UNICO lugar donde se entrega el token final de
// sesion (sin importar si se llego aqui por MFA de correo, por TOTP,
// o por recuperacion de clave) - por eso es el lugar correcto para
// actualizar FechaUltimoAcceso, y asi el trigger de Bitacora siempre
// tiene una señal confiable de "este login se completo".
async function emitirSesion(usuario) {
  await usuariosRepository.actualizarUltimoAcceso(usuario.UsuarioID);
  return { token: firmarTokenAcceso(usuario), usuario: datosPublicos(usuario) };
}

module.exports = {
  login,
  cambiarClave,
  cambiarClaveVencida,
  aplicarClaveNueva,
  emitirSesion,
  confirmarMfa,
  reenviarMfa,
  confirmarTotpLogin,
  iniciarActivacionTotp,
  confirmarActivacionTotp,
  desactivarTotp,
  JWT_SECRET,
};
