
const usuariosRepository = require('../data/usuariosRepository');
const clientesRepository = require('../data/clientesRepository');
const authService = require('./authService');
const clienteAuthService = require('./clienteAuthService');
const emailService = require('./emailService');
const ValidationError = require('./ValidationError');

const EXPIRA_MINUTOS = 15;
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I, para que no se confundan al leerlo

function generarCodigo() {
  let codigo = '';
  for (let i = 0; i < 6; i += 1) {
    codigo += ALFABETO[Math.floor(Math.random() * ALFABETO.length)];
  }
  return codigo;
}

async function enviarCodigoPorCorreo(correo, codigo) {
  await emailService.enviarCorreo({
    para: correo,
    asunto: 'Código para recuperar tu clave - AutoStyle Detailing',
    texto: `Tu código de recuperación es: ${codigo}\n\nEste código vence en ${EXPIRA_MINUTOS} minutos. Si tú no pediste esto, puedes ignorar este correo.`,
    html: `<p>Tu código de recuperación es:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px;">${codigo}</p><p>Este código vence en ${EXPIRA_MINUTOS} minutos. Si tú no pediste esto, puedes ignorar este correo.</p>`,
  });
}

async function solicitar(correoCrudo) {
  const correo = (correoCrudo || '').trim().toLowerCase();
  if (!correo) throw new ValidationError({ correo: 'El correo es obligatorio.' });

  const usuario = await usuariosRepository.obtenerPorCorreo(correo);
  if (usuario) {
    const codigo = generarCodigo();
    await usuariosRepository.guardarCodigoRecuperacion(usuario.UsuarioID, codigo, EXPIRA_MINUTOS);
    await enviarCodigoPorCorreo(usuario.Correo, codigo);
  } else {
    const cliente = await clientesRepository.obtenerPorEmail(correo);
    if (cliente && cliente.ClaveHash) {
      const codigo = generarCodigo();
      await clientesRepository.guardarCodigoRecuperacion(cliente.ClienteID, codigo, EXPIRA_MINUTOS);
      await enviarCodigoPorCorreo(cliente.Email, codigo);
    }
  }

  // Por seguridad, el mensaje es el MISMO exista o no exista la cuenta:
  // si no, cualquiera podria usar este formulario para ir adivinando
  // que correos estan registrados en el sistema.
  return { mensaje: 'Si ese correo está registrado, te mandamos un código de recuperación.' };
}

function codigoInvalido() {
  return new ValidationError({ codigo: 'El código no es válido o ya venció. Pide uno nuevo.' });
}

function codigoCoincide(cuenta, codigo) {
  if (!cuenta.CodigoRecuperacion || !cuenta.CodigoRecuperacionExpira) return false;
  if (cuenta.CodigoRecuperacion.toUpperCase() !== (codigo || '').trim().toUpperCase()) return false;
  return new Date(cuenta.CodigoRecuperacionExpira) > new Date();
}

async function confirmar(correoCrudo, codigo, claveNueva) {
  const correo = (correoCrudo || '').trim().toLowerCase();
  if (!correo) throw new ValidationError({ correo: 'El correo es obligatorio.' });
  if (!codigo) throw new ValidationError({ codigo: 'El código es obligatorio.' });

  const usuario = await usuariosRepository.obtenerPorCorreo(correo);
  if (usuario) {
    if (!codigoCoincide(usuario, codigo)) throw codigoInvalido();
    await authService.aplicarClaveNueva(usuario, claveNueva);
    return { tipo: 'admin', ...(await authService.emitirSesion(usuario)) };
  }

  const cliente = await clientesRepository.obtenerPorEmail(correo);
  if (cliente && cliente.ClaveHash) {
    if (!codigoCoincide(cliente, codigo)) throw codigoInvalido();
    await clienteAuthService.aplicarClaveNueva(cliente, claveNueva);
    return { tipo: 'cliente', ...(await clienteAuthService.emitirSesion(cliente)) };
  }

  // Ni usuario ni cliente coinciden (o el cliente es invitado sin
  // clave): mismo error generico que un codigo incorrecto, por la
  // misma razon de no revelar si el correo existe o no.
  throw codigoInvalido();
}

module.exports = { solicitar, confirmar };
