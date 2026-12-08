

const bcrypt = require('bcryptjs');
const usuariosRepository = require('../data/usuariosRepository');
const ValidationError = require('./ValidationError');
const politicaClave = require('./politicaClave');

const ROLES_VALIDOS = ['Dueño', 'Empleado'];

// Bien en el pasado, mas alla de cualquier VIGENCIA_DIAS que se use:
// asi la cuenta SIEMPRE arranca con la clave "vencida", sin importar
// si VIGENCIA_DIAS cambia algun dia.
const FECHA_YA_VENCIDA = new Date('2000-01-01T00:00:00.000Z');

function validarCorreoYRol({ correo, rol }) {
  const campos = {};
  const correoLimpio = (correo || '').trim().toLowerCase();
  const rolLimpio = (rol || '').trim();

  if (!correoLimpio || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
    campos.correo = 'El correo no tiene un formato válido.';
  }
  if (!ROLES_VALIDOS.includes(rolLimpio)) {
    campos.rol = `El rol debe ser: ${ROLES_VALIDOS.join(' o ')}.`;
  }
  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  return { correo: correoLimpio, rol: rolLimpio };
}

async function listar() {
  return usuariosRepository.obtenerTodos();
}

// modificadoPor (H7): el correo del Dueño que crea la cuenta nueva -
// el actor, no la cuenta recien creada (ver nota en usuariosRepository.crear).
async function crear(datos, modificadoPor) {
  const { correo, rol } = validarCorreoYRol(datos);

  const existente = await usuariosRepository.obtenerPorCorreo(correo);
  if (existente) {
    throw new ValidationError({ correo: 'Ya existe una cuenta del panel con ese correo.' });
  }

  const claveTemporal = politicaClave.generarClaveTemporal();
  const claveHash = await bcrypt.hash(claveTemporal, 10);

  const usuario = await usuariosRepository.crear({
    correo,
    claveHash,
    rol,
    fechaCambioClave: FECHA_YA_VENCIDA,
    modificadoPor,
  });

  // Esta es la UNICA vez que la clave temporal existe en texto plano:
  // la ruta se la muestra al dueño para que se la de al empleado, y
  // de aqui para adelante solo existe el hash en la base de datos.
  return { usuario, claveTemporal };
}

async function eliminar(usuarioId, solicitanteId, modificadoPor) {
  const usuario = await usuariosRepository.obtenerPorId(usuarioId);
  if (!usuario) throw new ValidationError({ usuarioId: 'Esa cuenta no existe.' });

  if (usuario.UsuarioID === solicitanteId) {
    throw new ValidationError({ usuarioId: 'No puedes eliminar tu propia cuenta mientras estás conectado con ella.' });
  }

  if (usuario.Rol === 'Dueño') {
    const totalDuenos = await usuariosRepository.contarPorRol('Dueño');
    if (totalDuenos <= 1) {
      throw new ValidationError({ usuarioId: 'No puedes eliminar al último dueño: nadie más podría entrar al panel.' });
    }
  }

  await usuariosRepository.eliminar(usuarioId, modificadoPor);
}

module.exports = { listar, crear, eliminar };
