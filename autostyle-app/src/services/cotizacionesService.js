

const cotizacionesRepository = require('../data/cotizacionesRepository');
const serviciosService = require('./serviciosService');
const ValidationError = require('./ValidationError');

async function crear(datos) {
  const nombre = (datos.nombre || '').trim();
  const telefono = (datos.telefono || '').trim();
  const mensaje = (datos.mensaje || '').trim();
  const servicioInteres = datos.servicioInteres ? Number(datos.servicioInteres) : null;

  const campos = {};

  if (!nombre) {
    campos.nombre = 'El nombre es obligatorio.';
  }

  // Telefono costarricense: 8 digitos (se permite guion, ej. 8888-1234)
  const telefonoSoloDigitos = telefono.replace(/\D/g, '');
  if (!telefono) {
    campos.telefono = 'El telefono es obligatorio.';
  } else if (telefonoSoloDigitos.length !== 8) {
    campos.telefono = 'El telefono debe tener 8 digitos.';
  }

  if (servicioInteres) {
    const servicio = await serviciosService.obtenerPorId(servicioInteres);
    if (!servicio) {
      campos.servicioInteres = 'Selecciona un servicio valido.';
    }
  }

  if (Object.keys(campos).length > 0) {
    throw new ValidationError(campos);
  }

  return cotizacionesRepository.crear({ nombre, telefono, servicioInteres, mensaje });
}

// --- A partir de aqui: para el panel de administracion (H#15) ---

const ESTADOS_VALIDOS = ['Pendiente', 'Contactado', 'Cerrada'];

async function listarTodas() {
  return cotizacionesRepository.obtenerTodas();
}

async function cambiarEstado(cotizacionId, estado) {
  if (!ESTADOS_VALIDOS.includes(estado)) {
    throw new ValidationError({ estado: `El estado debe ser uno de: ${ESTADOS_VALIDOS.join(', ')}.` });
  }
  const existente = await cotizacionesRepository.obtenerPorId(cotizacionId);
  if (!existente) throw new ValidationError({ cotizacionId: 'Esa cotizacion no existe.' });

  return cotizacionesRepository.actualizarEstado(cotizacionId, estado);
}

module.exports = { crear, listarTodas, cambiarEstado };
