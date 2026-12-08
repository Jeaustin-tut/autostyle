/**
 * CAPA DE NEGOCIO - Empleados (H#18)
 */

const empleadosRepository = require('../data/empleadosRepository');
const ValidationError = require('./ValidationError');

function validar(datos) {
  const campos = {};
  const nombre = (datos.nombre || '').trim();
  const telefono = (datos.telefono || '').trim();
  const puesto = (datos.puesto || '').trim();
  const activo = datos.activo === undefined ? true : Boolean(datos.activo);

  if (!nombre) campos.nombre = 'El nombre es obligatorio.';

  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  return { nombre, telefono, puesto, activo };
}

async function listarActivos() {
  return empleadosRepository.obtenerActivos();
}

async function listarTodos() {
  return empleadosRepository.obtenerTodos();
}

async function crear(datos) {
  return empleadosRepository.crear(validar(datos));
}

async function actualizar(empleadoId, datos) {
  const existente = await empleadosRepository.obtenerPorId(empleadoId);
  if (!existente) throw new ValidationError({ empleadoId: 'Ese empleado no existe.' });
  return empleadosRepository.actualizar(empleadoId, validar(datos));
}

module.exports = { listarActivos, listarTodos, crear, actualizar };
