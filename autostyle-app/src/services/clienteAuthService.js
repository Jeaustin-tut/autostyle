

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const clientesRepository = require('../data/clientesRepository');
const ValidationError = require('./ValidationError');
const politicaClave = require('./politicaClave');
const emailService = require('./emailService');
const totpService = require('./totpService');

const JWT_SECRET = process.env.JWT_SECRET || 'autostyle-clave-secreta-desarrollo';
const DURACION_TOKEN = '30d'; // mas larga que la del panel: un cliente no quiere loguearse cada 8h
const DURACION_TOKEN_TEMPORAL = '10m';
const DURACION_TOKEN_MFA = `${politicaClave.MFA_MINUTOS}m`;
const DURACION_TOKEN_TOTP = '10m';
const ALFABETO_MFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I, igual que el de recuperacion

function firmarToken(cliente) {
  return jwt.sign(
    { ClienteID: cliente.ClienteID, Correo: cliente.Email, tipo: 'Cliente' },
    JWT_SECRET,
    { expiresIn: DURACION_TOKEN }
  );
}

function firmarTokenTemporal(clienteId) {
  return jwt.sign({ ClienteID: clienteId, tipo: 'ClienteClaveVencida' }, JWT_SECRET, { expiresIn: DURACION_TOKEN_TEMPORAL });
}

function firmarTokenMfa(clienteId) {
  return jwt.sign({ ClienteID: clienteId, tipo: 'ClienteMfaPendiente' }, JWT_SECRET, { expiresIn: DURACION_TOKEN_MFA });
}

function firmarTokenTotp(clienteId) {
  return jwt.sign({ ClienteID: clienteId, tipo: 'ClienteTotpPendiente' }, JWT_SECRET, { expiresIn: DURACION_TOKEN_TOTP });
}

function datosPublicos(cliente) {
  return { ClienteID: cliente.ClienteID, Nombre: cliente.Nombre, Telefono: cliente.Telefono, Email: cliente.Email, TotpHabilitado: !!cliente.TotpHabilitado };
}

function credencialesInvalidas() {
  const error = new ValidationError({ credenciales: 'Correo o clave incorrectos.' });
  error.status = 401;
  return error;
}

function claveVencida(cliente) {
  if (!cliente.FechaCambioClave) return false;
  const limite = new Date(cliente.FechaCambioClave);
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

// Compartida por cambiarClave, cambiarClaveVencida y la recuperacion
// por correo (recuperacionService.js la reutiliza).
async function aplicarClaveNueva(cliente, claveNueva) {
  politicaClave.validarPoliticaClave(claveNueva, 'claveNueva');

  const mismaQueActual = cliente.ClaveHash ? await bcrypt.compare(claveNueva, cliente.ClaveHash) : false;
  const historial = await clientesRepository.obtenerHistorialClaves(cliente.ClienteID, politicaClave.CLAVES_A_RECORDAR);
  if (mismaQueActual || (await algunaCoincide(claveNueva, historial))) {
    throw new ValidationError({ claveNueva: `No puedes repetir ninguna de tus últimas ${politicaClave.CLAVES_A_RECORDAR} claves.` });
  }

  if (cliente.ClaveHash) {
    await clientesRepository.agregarHistorialClave(cliente.ClienteID, cliente.ClaveHash);
  }
  const claveHash = await bcrypt.hash(claveNueva, 10);
  await clientesRepository.actualizarClave(cliente.ClienteID, claveHash);
  await clientesRepository.limpiarHistorialViejo(cliente.ClienteID, politicaClave.CLAVES_A_RECORDAR);
}

async function registro(datos) {
  const nombre = (datos.nombre || '').trim();
  const telefono = (datos.telefono || '').trim();
  const email = (datos.email || '').trim().toLowerCase();
  const clave = datos.clave || '';

  const campos = {};
  if (!nombre) campos.nombre = 'El nombre es obligatorio.';
  const telefonoSoloDigitos = telefono.replace(/\D/g, '');
  if (!telefono) {
    campos.telefono = 'El telefono es obligatorio.';
  } else if (telefonoSoloDigitos.length !== 8) {
    campos.telefono = 'El telefono debe tener 8 digitos.';
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    campos.email = 'El correo no tiene un formato valido.';
  }
  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  // HU1: la clave sigue la misma politica que el panel del dueño.
  politicaClave.validarPoliticaClave(clave, 'clave');

  const existente = await clientesRepository.obtenerPorEmail(email);
  if (existente) {
    throw new ValidationError({ email: 'Ya existe una cuenta con ese correo. Intenta iniciar sesion.' });
  }

  const claveHash = await bcrypt.hash(clave, 10);
  // modificadoPor (H7): en el auto-registro, el cliente es su propio
  // "actor" - usa su propio correo.
  const cliente = await clientesRepository.crear({ nombre, telefono, email, claveHash, esInvitado: false, modificadoPor: email });

  return { token: firmarToken(cliente), cliente: datosPublicos(cliente) };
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

function mfaCoincide(cliente, codigo) {
  if (!cliente.MfaCodigo || !cliente.MfaCodigoExpira) return false;
  if (cliente.MfaCodigo.toUpperCase() !== (codigo || '').trim().toUpperCase()) return false;
  return new Date(cliente.MfaCodigoExpira) > new Date();
}

async function iniciarMfaPendiente(cliente) {
  const codigo = generarCodigoMfa();
  await clientesRepository.guardarCodigoMfa(cliente.ClienteID, codigo, politicaClave.MFA_MINUTOS);
  await emailService.enviarCorreo({
    para: cliente.Email,
    asunto: 'Código para iniciar sesión - AutoStyle Detailing',
    texto: `Tu código para iniciar sesión es: ${codigo}\n\nEste código vence en ${politicaClave.MFA_MINUTOS} minutos. Si tú no intentaste iniciar sesión, cambia tu clave de inmediato.`,
    html: `<p>Tu código para iniciar sesión es:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px;">${codigo}</p><p>Este código vence en ${politicaClave.MFA_MINUTOS} minutos. Si tú no intentaste iniciar sesión, cambia tu clave de inmediato.</p>`,
  });
  return { mfaRequerido: true, mfaToken: firmarTokenMfa(cliente.ClienteID) };
}

function decodificarTokenMfa(mfaToken) {
  let decodificado;
  try {
    decodificado = jwt.verify(mfaToken || '', JWT_SECRET);
  } catch (error) {
    throw tokenMfaInvalido();
  }
  if (decodificado.tipo !== 'ClienteMfaPendiente') throw tokenMfaInvalido();
  return decodificado;
}

async function confirmarMfa(mfaToken, codigo) {
  const decodificado = decodificarTokenMfa(mfaToken);
  const cliente = await clientesRepository.obtenerPorId(decodificado.ClienteID);
  if (!cliente) throw credencialesInvalidas();

  if (!mfaCoincide(cliente, codigo)) throw codigoMfaInvalido();

  await clientesRepository.limpiarCodigoMfa(cliente.ClienteID);
  return await emitirSesion(cliente);
}

async function reenviarMfa(mfaToken) {
  const decodificado = decodificarTokenMfa(mfaToken);
  const cliente = await clientesRepository.obtenerPorId(decodificado.ClienteID);
  if (!cliente) throw credencialesInvalidas();
  return iniciarMfaPendiente(cliente);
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
  if (decodificado.tipo !== 'ClienteTotpPendiente') throw tokenTotpInvalido();
  return decodificado;
}

function iniciarTotpPendiente(cliente) {
  return { totpRequerido: true, totpToken: firmarTokenTotp(cliente.ClienteID) };
}

async function confirmarTotpLogin(totpToken, codigo) {
  const decodificado = decodificarTokenTotp(totpToken);
  const cliente = await clientesRepository.obtenerPorId(decodificado.ClienteID);
  if (!cliente || !cliente.TotpHabilitado) throw credencialesInvalidas();

  if (!(await totpService.verificarCodigo(codigo, cliente.TotpSecret))) throw codigoTotpInvalido();

  return await emitirSesion(cliente);
}

async function iniciarActivacionTotp(clienteId) {
  const cliente = await clientesRepository.obtenerPorId(clienteId);
  if (!cliente) throw credencialesInvalidas();

  const secreto = totpService.generarSecreto();
  await clientesRepository.guardarTotpPendiente(cliente.ClienteID, secreto);
  const qr = await totpService.generarQr(cliente.Email, secreto);

  return { qr, secreto };
}

async function confirmarActivacionTotp(clienteId, codigo) {
  const cliente = await clientesRepository.obtenerPorId(clienteId);
  if (!cliente) throw credencialesInvalidas();

  if (!cliente.TotpSecretPendiente) {
    throw new ValidationError({ codigo: 'Primero genera el código QR desde Seguridad.' });
  }
  if (!(await totpService.verificarCodigo(codigo, cliente.TotpSecretPendiente))) {
    throw codigoTotpInvalido();
  }

  await clientesRepository.activarTotp(cliente.ClienteID);
  return { mensaje: 'Google Authenticator fue activado. Desde ahora se va a pedir el código de la app en cada inicio de sesión.' };
}

async function desactivarTotp(clienteId, claveActual) {
  const cliente = await clientesRepository.obtenerPorId(clienteId);
  if (!cliente || !cliente.ClaveHash) throw credencialesInvalidas();

  const coincide = await bcrypt.compare(claveActual || '', cliente.ClaveHash);
  if (!coincide) throw new ValidationError({ claveActual: 'La clave actual no es correcta.' });

  await clientesRepository.desactivarTotp(cliente.ClienteID);
  return { mensaje: 'Google Authenticator fue desactivado. Ahora el código para iniciar sesión vuelve a llegar por correo.' };
}

async function login(datos) {
  const email = (datos.email || '').trim().toLowerCase();
  const clave = datos.clave || '';

  const campos = {};
  if (!email) campos.email = 'El correo es obligatorio.';
  if (!clave) campos.clave = 'La clave es obligatoria.';
  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  const cliente = await clientesRepository.obtenerPorEmail(email);
  if (!cliente || !cliente.ClaveHash) throw credencialesInvalidas();

  // H3: cuenta bloqueada temporalmente por demasiados intentos fallidos.
  if (cliente.BloqueadoHasta && new Date(cliente.BloqueadoHasta) > new Date()) {
    const minutosRestantes = Math.max(1, Math.ceil((new Date(cliente.BloqueadoHasta) - new Date()) / 60000));
    const error = new ValidationError({ credenciales: `Tu cuenta está bloqueada temporalmente por demasiados intentos fallidos. Intenta de nuevo en ${minutosRestantes} minuto(s), o recupera tu clave.` });
    error.status = 423;
    throw error;
  }

  const coincide = await bcrypt.compare(clave, cliente.ClaveHash);
  if (!coincide) {
    const intentos = await clientesRepository.incrementarIntentosFallidos(cliente.ClienteID);
    if (intentos >= politicaClave.MAX_INTENTOS_FALLIDOS) {
      await clientesRepository.bloquearPorMinutos(cliente.ClienteID, politicaClave.MINUTOS_BLOQUEO);
    }
    throw credencialesInvalidas();
  }

  await clientesRepository.resetearIntentosFallidos(cliente.ClienteID);

  // H2: vigencia de la clave.
  if (claveVencida(cliente)) {
    return { claveVencida: true, tokenTemporal: firmarTokenTemporal(cliente.ClienteID) };
  }

  // HU5: si esta cuenta activo Google Authenticator, el segundo factor
  // es el codigo de la app en vez del codigo por correo de HU4.
  if (cliente.TotpHabilitado) {
    return iniciarTotpPendiente(cliente);
  }

  // H#4: MFA obligatorio en todo login normal.
  return iniciarMfaPendiente(cliente);
}

async function cambiarClave(clienteId, claveActual, claveNueva) {
  const cliente = await clientesRepository.obtenerPorId(clienteId);
  if (!cliente || !cliente.ClaveHash) throw credencialesInvalidas();

  const coincide = await bcrypt.compare(claveActual || '', cliente.ClaveHash);
  if (!coincide) throw new ValidationError({ claveActual: 'La clave actual no es correcta.' });

  await aplicarClaveNueva(cliente, claveNueva);
  return { mensaje: 'Tu clave fue actualizada.' };
}

async function cambiarClaveVencida(tokenTemporal, claveNueva) {
  let decodificado;
  try {
    decodificado = jwt.verify(tokenTemporal || '', JWT_SECRET);
  } catch (error) {
    const err = new ValidationError({ tokenTemporal: 'El tiempo para cambiar tu clave venció, inicia sesión de nuevo.' });
    err.status = 401;
    throw err;
  }
  if (decodificado.tipo !== 'ClienteClaveVencida') {
    const err = new ValidationError({ tokenTemporal: 'Token inválido.' });
    err.status = 401;
    throw err;
  }

  const cliente = await clientesRepository.obtenerPorId(decodificado.ClienteID);
  if (!cliente) throw credencialesInvalidas();

  await aplicarClaveNueva(cliente, claveNueva);

  // Ese login original no paso por MFA/TOTP (se desvio aqui por la
  // clave vencida), asi que igual hay que pedirlo antes de la sesion
  // de verdad, respetando cual de los dos tiene activado (HU5).
  if (cliente.TotpHabilitado) {
    return iniciarTotpPendiente(cliente);
  }
  return iniciarMfaPendiente(cliente);
}

// H7: igual que authService.emitirSesion - unico lugar donde se
// entrega el token final de sesion de un cliente, asi que es el
// lugar correcto para actualizar FechaUltimoAcceso.
async function emitirSesion(cliente) {
  await clientesRepository.actualizarUltimoAcceso(cliente.ClienteID);
  return { token: firmarToken(cliente), cliente: datosPublicos(cliente) };
}

module.exports = {
  registro,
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
