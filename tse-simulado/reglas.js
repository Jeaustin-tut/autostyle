/**
 * Reglas del TSE simulado: que es una identificacion valida.
 * ---------------------------------------------------------------
 *   nacional   -> cedula de 9 digitos (ej. 1-0111-0111 o 101110111)
 *   extranjero -> DIMEX de 11 o 12 digitos
 * Se aceptan guiones y espacios al escribir; se guardan solo los digitos.
 */

const TIPOS = {
  nacional: { tipo: 'Nacional', etiqueta: 'cédula', patron: /^[1-9]\d{8}$/, ayuda: 'La cédula debe tener 9 dígitos (ej. 1-0111-0111).' },
  extranjero: { tipo: 'Extranjero', etiqueta: 'DIMEX', patron: /^[1-9]\d{10,11}$/, ayuda: 'El DIMEX debe tener 11 o 12 dígitos.' },
};

function soloDigitos(texto) {
  return String(texto ?? '').replace(/[\s-]/g, '');
}

/**
 * Devuelve { ok: true, tipo, identificacion } o { ok: false, campos }.
 */
function validarConsulta(cuerpo) {
  const campos = {};
  const clave = String(cuerpo?.tipo ?? '').trim().toLowerCase();
  const regla = TIPOS[clave];

  if (!regla) campos.tipo = 'Indica si la persona es "nacional" o "extranjero".';

  const identificacion = soloDigitos(cuerpo?.identificacion);
  if (!identificacion) {
    campos.identificacion = 'La identificación es obligatoria.';
  } else if (!/^\d+$/.test(identificacion)) {
    campos.identificacion = 'La identificación solo puede llevar números (los guiones se ignoran).';
  } else if (regla && !regla.patron.test(identificacion)) {
    campos.identificacion = regla.ayuda;
  }

  if (Object.keys(campos).length > 0) return { ok: false, campos };
  return { ok: true, tipo: regla.tipo, identificacion };
}

/** Deja solo los ultimos 3 digitos visibles: ******123 */
function enmascarar(identificacion) {
  const texto = String(identificacion);
  return '*'.repeat(Math.max(texto.length - 3, 0)) + texto.slice(-3);
}

function nombreCompleto({ Nombre, PrimerApellido, SegundoApellido }) {
  return [Nombre, PrimerApellido, SegundoApellido].filter(Boolean).join(' ');
}

module.exports = { TIPOS, validarConsulta, enmascarar, nombreCompleto, soloDigitos };
