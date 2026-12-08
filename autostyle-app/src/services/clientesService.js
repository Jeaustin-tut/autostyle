/**
 * CAPA DE NEGOCIO - Clientes (H#16)
 */

const clientesRepository = require('../data/clientesRepository');
const ValidationError = require('./ValidationError');

function validar(datos) {
  const campos = {};
  const nombre = (datos.nombre || '').trim();
  const telefono = (datos.telefono || '').trim();
  const email = (datos.email || '').trim();
  const direccion = (datos.direccion || '').trim();

  if (!nombre) campos.nombre = 'El nombre es obligatorio.';

  const telefonoSoloDigitos = telefono.replace(/\D/g, '');
  if (!telefono) {
    campos.telefono = 'El telefono es obligatorio.';
  } else if (telefonoSoloDigitos.length !== 8) {
    campos.telefono = 'El telefono debe tener 8 digitos.';
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    campos.email = 'El correo no tiene un formato valido.';
  }

  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  return { nombre, telefono, email, direccion };
}

async function listarTodos() {
  return clientesRepository.obtenerTodos();
}

async function obtenerPorId(clienteId) {
  return clientesRepository.obtenerPorId(clienteId);
}

// modificadoPor (H7): el correo del dueno/empleado que crea/edita el
// cliente desde el panel (ver clientesAdminRoutes.js).
async function crear(datos, modificadoPor) {
  return clientesRepository.crear({ ...validar(datos), modificadoPor });
}

async function actualizar(clienteId, datos, modificadoPor) {
  const existente = await clientesRepository.obtenerPorId(clienteId);
  if (!existente) throw new ValidationError({ clienteId: 'Ese cliente no existe.' });
  return clientesRepository.actualizar(clienteId, { ...validar(datos), modificadoPor });
}

async function eliminar(clienteId, modificadoPor) {
  const existente = await clientesRepository.obtenerPorId(clienteId);
  if (!existente) throw new ValidationError({ clienteId: 'Ese cliente no existe.' });
  try {
    return await clientesRepository.eliminar(clienteId, modificadoPor);
  } catch (error) {
    // Si el cliente tiene vehiculos (FK ON DELETE CASCADE los borra, pero
    // si en el futuro eso cambia, dejamos un mensaje claro en vez del error crudo de SQL).
    throw new ValidationError({ clienteId: 'No se pudo eliminar: revisa que no tenga vehiculos o citas asociadas.' });
  }
}

module.exports = { listarTodos, obtenerPorId, crear, actualizar, eliminar };
