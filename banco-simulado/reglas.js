/**
 * BANCO SIMULADO - reglas de negocio (sin HTTP, para poder probarlas solas)
 * --------------------------------------------------------------- */

const crypto = require('crypto');

const MARCAS = [
  { nombre: 'VISA', prefijo: '4', largo: 16, largoCvv: 3 },
  { nombre: 'MASTERCARD', prefijo: '5', largo: 16, largoCvv: 3 },
  { nombre: 'AMERICAN EXPRESS', prefijo: '3', largo: 15, largoCvv: 4 },
];

const MONTO_MAXIMO = 10000000; // colones por transaccion
const ANIOS_MAXIMOS_VIGENCIA = 20;

function quitarSeparadores(texto) {
  return String(texto === undefined || texto === null ? '' : texto).replace(/[\s-]/g, '');
}

function detectarMarca(numeroLimpio) {
  return MARCAS.find((m) => numeroLimpio.startsWith(m.prefijo)) || null;
}

function validarMonto(monto) {
  const valor = Number(monto);
  if (monto === undefined || monto === null || monto === '' || !Number.isFinite(valor) || valor <= 0) {
    return { error: 'El monto debe ser un número mayor a cero.' };
  }
  if (valor > MONTO_MAXIMO) {
    return { error: `El monto no puede pasar de ₡${MONTO_MAXIMO.toLocaleString('es-CR')} por transacción.` };
  }
  return { valor: Math.round(valor * 100) / 100 };
}

// "12/30" o "12/2030". La tarjeta sirve hasta el ULTIMO dia de ese mes.
function validarVencimiento(texto, ahora) {
  const limpio = String(texto === undefined || texto === null ? '' : texto).trim();
  const partes = /^(\d{2})\s*\/\s*(\d{2}|\d{4})$/.exec(limpio);
  if (!partes) return { error: 'Escribe la fecha de vencimiento como MM/AA (ejemplo: 08/29).' };

  const mes = Number(partes[1]);
  let anio = Number(partes[2]);
  if (anio < 100) anio += 2000;
  if (mes < 1 || mes > 12) return { error: 'El mes de vencimiento debe estar entre 01 y 12.' };

  const anioActual = ahora.getFullYear();
  const mesActual = ahora.getMonth() + 1;
  if (anio < anioActual || (anio === anioActual && mes < mesActual)) {
    return { error: 'La tarjeta está vencida.' };
  }
  if (anio > anioActual + ANIOS_MAXIMOS_VIGENCIA) {
    return { error: 'La fecha de vencimiento no es válida.' };
  }
  return { mes, anio };
}

/**
 * Revisa numero, vencimiento y CVV. Devuelve { campos } con los errores
 * (vacio si todo esta bien) y, si el numero es reconocible, la marca.
 */
function validarTarjeta({ numero, vencimiento, cvv } = {}, ahora = new Date()) {
  const campos = {};
  const numeroLimpio = quitarSeparadores(numero);
  let marca = null;

  if (!numeroLimpio) {
    campos.numero = 'El número de tarjeta es obligatorio.';
  } else if (!/^\d+$/.test(numeroLimpio)) {
    campos.numero = 'El número de tarjeta solo puede tener dígitos.';
  } else {
    marca = detectarMarca(numeroLimpio);
    if (!marca) {
      campos.numero = 'Solo se aceptan VISA (empieza con 4), MASTERCARD (empieza con 5) o AMERICAN EXPRESS (empieza con 3).';
    } else if (numeroLimpio.length !== marca.largo) {
      campos.numero = `Una tarjeta ${marca.nombre} tiene ${marca.largo} dígitos (escribiste ${numeroLimpio.length}).`;
    }
  }

  const venc = validarVencimiento(vencimiento, ahora);
  if (venc.error) campos.vencimiento = venc.error;

  const cvvLimpio = String(cvv === undefined || cvv === null ? '' : cvv).trim();
  if (!cvvLimpio) {
    campos.cvv = 'El CVV es obligatorio.';
  } else if (!/^\d+$/.test(cvvLimpio)) {
    campos.cvv = 'El CVV solo puede tener dígitos.';
  } else if (marca && cvvLimpio.length !== marca.largoCvv) {
    campos.cvv = `El CVV de ${marca.nombre} tiene ${marca.largoCvv} dígitos.`;
  } else if (!marca && (cvvLimpio.length < 3 || cvvLimpio.length > 4)) {
    campos.cvv = 'El CVV tiene 3 o 4 dígitos.';
  }

  return { campos, marca, numeroLimpio };
}

// 88881234, 8888-1234, +506 8888-1234 o 50688881234  ->  "88881234"
function validarTelefonoSinpe(telefono) {
  let digitos = quitarSeparadores(telefono).replace(/^\+/, '');
  if (!digitos) return { error: 'El número de teléfono es obligatorio.' };
  if (!/^\d+$/.test(digitos)) return { error: 'El teléfono solo puede tener números.' };
  if (digitos.length === 11 && digitos.startsWith('506')) digitos = digitos.slice(3);
  if (digitos.length !== 8) return { error: 'El teléfono debe tener 8 dígitos.' };
  return { telefono: digitos };
}

// El "banco" decide por el final del numero (ver el encabezado del archivo).
function resultadoSimulado(texto, esSinpe) {
  const final = texto.slice(-4);
  if (final === '0000') {
    return esSinpe
      ? { codigo: 'SINPE_NO_AFILIADO', mensaje: 'Ese número de teléfono no tiene SINPE Móvil afiliado.' }
      : { codigo: 'TARJETA_RECHAZADA', mensaje: 'El banco emisor rechazó la tarjeta.' };
  }
  if (final === '0001') {
    return {
      codigo: 'FONDOS_INSUFICIENTES',
      mensaje: esSinpe ? 'La cuenta asociada al teléfono no tiene fondos suficientes.' : 'La tarjeta no tiene fondos suficientes.',
    };
  }
  return null; // aprobado
}

function generarReferencia(prefijo) {
  const aleatorio = crypto.randomBytes(6).toString('hex').toUpperCase().slice(0, 10);
  return `${prefijo}-${aleatorio}`;
}

module.exports = {
  MARCAS,
  MONTO_MAXIMO,
  detectarMarca,
  validarMonto,
  validarVencimiento,
  validarTarjeta,
  validarTelefonoSinpe,
  resultadoSimulado,
  generarReferencia,
};
