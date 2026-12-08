/**
 * CAPA DE NEGOCIO - Galeria (H#2)
 */

const galeriaRepository = require('../data/galeriaRepository');

async function listar(servicioIdCrudo) {
  let servicioId = null;
  if (servicioIdCrudo !== undefined && servicioIdCrudo !== null && servicioIdCrudo !== '') {
    const id = Number(servicioIdCrudo);
    // si mandan un filtro invalido, lo ignoramos en vez de romper la pagina
    servicioId = Number.isInteger(id) && id > 0 ? id : null;
  }
  return galeriaRepository.obtenerActivas(servicioId);
}

module.exports = { listar };
