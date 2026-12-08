/**
 * CAPA DE NEGOCIO - Socios comerciales
 * ---------------------------------------------------------------
 * Las reglas de los socios (formato de cedula juridica, telefono,
 * porcentaje, unicos, no borrar activos...) viven en la API de
 * Python, que es la dueña de esos datos. Aqui solo se hace lo que
 * le toca a Node:
 *   - revisar que el id sea un numero valido,
 *   - mandarle a Python UNICAMENTE los campos que existen (nada de
 *     reenviar basura que venga en el cuerpo),
 *   - decirle quien hizo el cambio (correo del usuario del panel).
 */

const { llamar } = require('../data/sociosApiClient');
const ValidationError = require('./ValidationError');

const CAMPOS = ['nombre', 'tipo', 'cedulaJuridica', 'correo', 'telefono', 'porcentaje', 'estado'];

function idValido(valor) {
  const id = Number(valor);
  if (!Number.isInteger(id) || id < 1) throw new ValidationError({ id: 'El id del socio no es valido.' });
  return id;
}

function soloCamposConocidos(datos) {
  const limpio = {};
  CAMPOS.forEach((campo) => {
    if (datos && datos[campo] !== undefined) limpio[campo] = datos[campo];
  });
  return limpio;
}

function listar(filtros = {}) {
  const { tipo, estado, buscar } = filtros;
  return llamar('GET', '/api/socios', { consulta: { tipo, estado, buscar } });
}

function listarTipos() {
  return llamar('GET', '/api/socios/tipos');
}

function obtener(id) {
  return llamar('GET', `/api/socios/${idValido(id)}`);
}

function crear(datos, modificadoPor) {
  return llamar('POST', '/api/socios', { cuerpo: soloCamposConocidos(datos), modificadoPor });
}

function actualizar(id, datos, modificadoPor) {
  return llamar('PUT', `/api/socios/${idValido(id)}`, { cuerpo: soloCamposConocidos(datos), modificadoPor });
}

function cambiarEstado(id, estado, modificadoPor) {
  return llamar('PATCH', `/api/socios/${idValido(id)}/estado`, { cuerpo: { estado }, modificadoPor });
}

function eliminar(id, modificadoPor) {
  return llamar('DELETE', `/api/socios/${idValido(id)}`, { modificadoPor });
}

module.exports = { listar, listarTipos, obtener, crear, actualizar, cambiarEstado, eliminar };
