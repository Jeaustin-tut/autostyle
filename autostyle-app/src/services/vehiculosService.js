/**
 * CAPA DE NEGOCIO - Vehiculos (H#17)
 */

const vehiculosRepository = require('../data/vehiculosRepository');
const clientesRepository = require('../data/clientesRepository');
const ValidationError = require('./ValidationError');

async function validar(datos) {
  const campos = {};
  const clienteId = Number(datos.clienteId);
  const marca = (datos.marca || '').trim();
  const modelo = (datos.modelo || '').trim();
  const anio = datos.anio ? Number(datos.anio) : null;
  const placa = (datos.placa || '').trim().toUpperCase();
  const color = (datos.color || '').trim();

  if (!Number.isInteger(clienteId) || clienteId <= 0) {
    campos.clienteId = 'Debes indicar a que cliente pertenece el vehiculo.';
  } else {
    const cliente = await clientesRepository.obtenerPorId(clienteId);
    if (!cliente) campos.clienteId = 'Ese cliente no existe.';
  }

  if (!marca) campos.marca = 'La marca es obligatoria.';
  if (!modelo) campos.modelo = 'El modelo es obligatorio.';
  if (!placa) campos.placa = 'La placa es obligatoria.';
  if (anio !== null && (!Number.isInteger(anio) || anio < 1950 || anio > 2100)) {
    campos.anio = 'El año no es valido.';
  }

  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  return { clienteId, marca, modelo, anio, placa, color };
}

async function listarTodos() {
  return vehiculosRepository.obtenerTodos();
}

async function listarPorCliente(clienteId) {
  return vehiculosRepository.obtenerPorCliente(clienteId);
}

// modificadoPor (H7): correo del dueno/empleado (panel) o del propio
// cliente (self-service desde "Mis vehiculos").
async function crear(datos, modificadoPor) {
  const limpio = await validar(datos);
  try {
    return await vehiculosRepository.crear({ ...limpio, modificadoPor });
  } catch (error) {
    if (String(error.message || '').includes('UNIQUE')) {
      throw new ValidationError({ placa: 'Ya existe un vehiculo registrado con esa placa.' });
    }
    throw error;
  }
}

async function actualizar(vehiculoId, datos, modificadoPor) {
  const existente = await vehiculosRepository.obtenerPorId(vehiculoId);
  if (!existente) throw new ValidationError({ vehiculoId: 'Ese vehiculo no existe.' });

  const limpio = await validar(datos);
  try {
    return await vehiculosRepository.actualizar(vehiculoId, { ...limpio, modificadoPor });
  } catch (error) {
    if (String(error.message || '').includes('UNIQUE')) {
      throw new ValidationError({ placa: 'Ya existe un vehiculo registrado con esa placa.' });
    }
    throw error;
  }
}

async function eliminar(vehiculoId, modificadoPor) {
  const existente = await vehiculosRepository.obtenerPorId(vehiculoId);
  if (!existente) throw new ValidationError({ vehiculoId: 'Ese vehiculo no existe.' });
  return vehiculosRepository.eliminar(vehiculoId, modificadoPor);
}

module.exports = { listarTodos, listarPorCliente, crear, actualizar, eliminar };
