/**
 * CAPA DE NEGOCIO - Citas (H#18) y CitaDetalle (H#19)
 * ---------------------------------------------------------------
 */

const citasRepository = require('../data/citasRepository');
const clientesRepository = require('../data/clientesRepository');
const vehiculosRepository = require('../data/vehiculosRepository');
const empleadosRepository = require('../data/empleadosRepository');
const serviciosRepository = require('../data/serviciosRepository');
const ValidationError = require('./ValidationError');

const ESTADOS_VALIDOS = ['Programada', 'En proceso', 'Completada', 'Cancelada'];

async function validar(datos) {
  const campos = {};
  const clienteId = Number(datos.clienteId);
  const vehiculoId = Number(datos.vehiculoId);
  const empleadoId = Number(datos.empleadoId);
  const fechaHora = datos.fechaHora ? new Date(datos.fechaHora) : null;
  const notas = (datos.notas || '').trim();

  if (!Number.isInteger(clienteId) || !(await clientesRepository.obtenerPorId(clienteId))) {
    campos.clienteId = 'Selecciona un cliente valido.';
  }
  if (!Number.isInteger(vehiculoId) || !(await vehiculosRepository.obtenerPorId(vehiculoId))) {
    campos.vehiculoId = 'Selecciona un vehiculo valido.';
  }
  if (!Number.isInteger(empleadoId) || !(await empleadosRepository.obtenerPorId(empleadoId))) {
    campos.empleadoId = 'Selecciona un empleado valido.';
  }
  if (!fechaHora || Number.isNaN(fechaHora.getTime())) {
    campos.fechaHora = 'La fecha y hora de la cita no son validas.';
  }

  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  return { clienteId, vehiculoId, empleadoId, fechaHora, notas };
}

function esErrorDeHorarioDuplicado(error) {
  // SQL Server: "Violation of UNIQUE KEY constraint..." sobre el indice UQ_Citas_EmpleadoHora.
  return String(error.message || '').includes('UQ_Citas_EmpleadoHora');
}

async function listarTodas() {
  return citasRepository.obtenerTodas();
}

// modificadoPor (H7): el correo del dueno o empleado que crea/edita
// la cita (ambos roles pueden manejar citas, ver H6-authz).
async function crear(datos, modificadoPor) {
  const limpio = await validar(datos);
  try {
    const cita = await citasRepository.crear({ ...limpio, modificadoPor });
    return cita;
  } catch (error) {
    if (esErrorDeHorarioDuplicado(error)) {
      throw new ValidationError({ fechaHora: 'Ese empleado ya tiene otra cita a esa misma hora.' });
    }
    throw error;
  }
}

async function actualizar(citaId, datos, modificadoPor) {
  const existente = await citasRepository.obtenerPorId(citaId);
  if (!existente) throw new ValidationError({ citaId: 'Esa cita no existe.' });

  const limpio = await validar(datos);
  try {
    return await citasRepository.actualizar(citaId, { ...limpio, modificadoPor });
  } catch (error) {
    if (esErrorDeHorarioDuplicado(error)) {
      throw new ValidationError({ fechaHora: 'Ese empleado ya tiene otra cita a esa misma hora.' });
    }
    throw error;
  }
}

async function cambiarEstado(citaId, estado, modificadoPor) {
  if (!ESTADOS_VALIDOS.includes(estado)) {
    throw new ValidationError({ estado: `El estado debe ser uno de: ${ESTADOS_VALIDOS.join(', ')}.` });
  }
  const existente = await citasRepository.obtenerPorId(citaId);
  if (!existente) throw new ValidationError({ citaId: 'Esa cita no existe.' });
  return citasRepository.actualizarEstado(citaId, estado, modificadoPor);
}

// --- CitaDetalle (H#19) ---

async function listarDetalle(citaId) {
  const cita = await citasRepository.obtenerPorId(citaId);
  if (!cita) throw new ValidationError({ citaId: 'Esa cita no existe.' });
  return citasRepository.obtenerDetalle(citaId);
}

async function agregarServicio(citaId, servicioId) {
  const cita = await citasRepository.obtenerPorId(citaId);
  if (!cita) throw new ValidationError({ citaId: 'Esa cita no existe.' });

  const servicio = await serviciosRepository.obtenerPorId(servicioId);
  if (!servicio) throw new ValidationError({ servicioId: 'Ese servicio no existe o esta inactivo.' });

  // El precio se "congela" aqui (PrecioAplicado): si despues el precio del
  // servicio cambia, esta cita conserva el precio de cuando se agrego.
  return citasRepository.agregarDetalle(citaId, servicioId, servicio.Precio);
}

async function quitarServicio(citaDetalleId) {
  return citasRepository.eliminarDetalle(citaDetalleId);
}

module.exports = {
  listarTodas,
  crear,
  actualizar,
  cambiarEstado,
  listarDetalle,
  agregarServicio,
  quitarServicio,
};
