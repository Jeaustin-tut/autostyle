
const facturasRepository = require('../data/facturasRepository');
const citasRepository = require('../data/citasRepository');
const ValidationError = require('./ValidationError');

const PORCENTAJE_IVA = 0.13;
const METODOS_VALIDOS = ['Efectivo', 'Tarjeta', 'Sinpe'];

function redondear(numero) {
  return Math.round(numero * 100) / 100;
}

async function listarTodas() {
  return facturasRepository.obtenerTodas();
}

// Genera la factura de una cita (H#20): solo se puede facturar una cita
// Completada que todavia no tenga factura, y que tenga al menos un servicio.
async function generar(citaId, metodoPago, modificadoPor) {
  const cita = await citasRepository.obtenerPorId(citaId);
  if (!cita) throw new ValidationError({ citaId: 'Esa cita no existe.' });

  if (cita.Estado !== 'Completada') {
    throw new ValidationError({ citaId: 'Solo se pueden facturar citas en estado "Completada".' });
  }

  const yaFacturada = await facturasRepository.obtenerPorCita(citaId);
  if (yaFacturada) {
    throw new ValidationError({ citaId: 'Esta cita ya tiene una factura generada.' });
  }

  if (!METODOS_VALIDOS.includes(metodoPago)) {
    throw new ValidationError({ metodoPago: `El metodo de pago debe ser uno de: ${METODOS_VALIDOS.join(', ')}.` });
  }

  const detalle = await citasRepository.obtenerDetalle(citaId);
  if (detalle.length === 0) {
    throw new ValidationError({ citaId: 'Esta cita no tiene ningun servicio agregado, no se puede facturar.' });
  }

  const subtotal = redondear(detalle.reduce((suma, item) => suma + Number(item.PrecioAplicado), 0));
  const impuesto = redondear(subtotal * PORCENTAJE_IVA);
  const total = redondear(subtotal + impuesto);

  return facturasRepository.crear({ citaId, subtotal, impuesto, total, metodoPago, modificadoPor });
}

async function marcarPagada(facturaId, modificadoPor) {
  const actualizada = await facturasRepository.marcarPagada(facturaId, modificadoPor);
  if (!actualizada) throw new ValidationError({ facturaId: 'Esa factura no existe.' });
  return actualizada;
}

module.exports = { listarTodas, generar, marcarPagada };
