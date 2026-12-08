

const serviciosRepository = require('../data/serviciosRepository');
const ValidationError = require('./ValidationError');

async function listarActivos() {
  return serviciosRepository.obtenerActivos();
}

async function obtenerPorId(servicioId) {
  const id = Number(servicioId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return serviciosRepository.obtenerPorId(id);
}

// --- A partir de aqui: reglas para el panel de administracion (H#13) ---

function validar(datos) {
  const campos = {};
  const nombre = (datos.nombre || '').trim();
  const descripcion = (datos.descripcion || '').trim();
  const precio = Number(datos.precio);
  const duracionMinutos = Number(datos.duracionMinutos);
  const activo = datos.activo === undefined ? true : Boolean(datos.activo);

  if (!nombre) campos.nombre = 'El nombre es obligatorio.';
  if (!Number.isFinite(precio) || precio <= 0) campos.precio = 'El precio debe ser un numero mayor a 0.';
  if (!Number.isInteger(duracionMinutos) || duracionMinutos <= 0) {
    campos.duracionMinutos = 'La duracion debe ser un numero entero de minutos mayor a 0.';
  }

  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  return { nombre, descripcion, precio, duracionMinutos, activo };
}

async function listarTodos() {
  return serviciosRepository.obtenerTodos();
}

// modificadoPor (H7): el correo de quien crea/edita, para la Bitacora.
async function crear(datos, modificadoPor) {
  return serviciosRepository.crear({ ...validar(datos), modificadoPor });
}

async function actualizar(servicioId, datos, modificadoPor) {
  const existente = await serviciosRepository.obtenerTodos();
  const encontrado = existente.find((s) => s.ServicioID === Number(servicioId));
  if (!encontrado) throw new ValidationError({ servicioId: 'Ese servicio no existe.' });

  const actualizado = await serviciosRepository.actualizar(servicioId, { ...validar(datos), modificadoPor });
  return actualizado;
}

async function desactivar(servicioId, modificadoPor) {
  return serviciosRepository.desactivar(servicioId, modificadoPor);
}

module.exports = { listarActivos, obtenerPorId, listarTodos, crear, actualizar, desactivar };
