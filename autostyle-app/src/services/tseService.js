/**
 * CAPA DE LOGICA - Consulta de identidad al TSE (simulado)
 * ---------------------------------------------------------------
 * Para el registro de cuenta: la persona dice si es nacional o extranjero
 * y escribe su identificacion; el TSE devuelve su nombre y apellidos para
 * autocompletar el formulario.
 *
 * Aqui solo se revisa lo basico (tipo y que sean digitos) para no mandar
 * basura; las reglas de verdad (9 digitos de cedula, 11-12 de DIMEX) las
 * aplica el TSE. De lo que contesta el TSE solo se deja pasar lo necesario
 * para el formulario (nombre y apellidos): nada mas sale hacia el navegador.
 *
 * AutoStyle NO guarda la identificacion: el cliente se registra solo con
 * el nombre completo en el campo Nombre de siempre.
 */

const tseClient = require('../data/tseClient');

const TseError = tseClient.TseError;
const TIPOS = ['nacional', 'extranjero'];

async function consultar(datos) {
  const tipo = String(datos?.tipo ?? '').trim().toLowerCase();
  const identificacion = String(datos?.identificacion ?? '').replace(/[\s-]/g, '');

  const campos = {};
  if (!TIPOS.includes(tipo)) campos.tipo = 'Elige si eres nacional o extranjero.';
  if (!identificacion) campos.identificacion = 'Escribe tu identificación.';
  else if (!/^\d+$/.test(identificacion)) campos.identificacion = 'La identificación solo puede llevar números.';
  else if (identificacion.length > 12) campos.identificacion = 'La identificación es demasiado larga.';

  if (Object.keys(campos).length > 0) {
    throw new TseError(400, Object.values(campos).join(' '), campos);
  }

  const persona = await tseClient.consultar(tipo, identificacion);

  return {
    encontrada: true,
    nombre: persona.nombre,
    primerApellido: persona.primerApellido,
    segundoApellido: persona.segundoApellido || '',
    nombreCompleto: persona.nombreCompleto || [persona.nombre, persona.primerApellido, persona.segundoApellido].filter(Boolean).join(' '),
  };
}

module.exports = { TseError, consultar };
