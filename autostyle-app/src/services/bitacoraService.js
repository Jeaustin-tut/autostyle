/**
 * CAPA DE NEGOCIO - Bitacora (H7)
 * ---------------------------------------------------------------
 * Nada de reglas complicadas: solo valida los filtros que puede
 * mandar el panel y arma la respuesta con paginacion.
 */

const bitacoraRepository = require('../data/bitacoraRepository');

function limpiarFiltros(query) {
  const tabla = (query.tabla || '').trim();
  const accion = (query.accion || '').trim();
  const desde = query.desde ? new Date(`${query.desde}T00:00:00.000Z`) : null;
  const hasta = query.hasta ? new Date(`${query.hasta}T23:59:59.999Z`) : null;
  const pagina = Number(query.pagina) || 1;

  return {
    tabla: tabla || undefined,
    accion: accion || undefined,
    desde: desde && !Number.isNaN(desde.getTime()) ? desde : undefined,
    hasta: hasta && !Number.isNaN(hasta.getTime()) ? hasta : undefined,
    pagina,
  };
}

async function listar(query) {
  const filtros = limpiarFiltros(query || {});
  const [filas, total] = await Promise.all([
    bitacoraRepository.listar(filtros),
    bitacoraRepository.contar(filtros),
  ]);

  return {
    filas,
    total,
    pagina: filtros.pagina,
    totalPaginas: Math.max(1, Math.ceil(total / bitacoraRepository.TAMANO_PAGINA)),
  };
}

async function obtenerOpcionesFiltro() {
  const [tablas, acciones] = await Promise.all([
    bitacoraRepository.obtenerTablasDistintas(),
    bitacoraRepository.obtenerAccionesDistintas(),
  ]);
  return { tablas, acciones };
}

module.exports = { listar, obtenerOpcionesFiltro };
