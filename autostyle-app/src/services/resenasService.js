/**
 * CAPA DE NEGOCIO - Reseñas (H#12)
 */

const resenasRepository = require('../data/resenasRepository');

async function listarConPromedio() {
  const [resenas, promedio] = await Promise.all([
    resenasRepository.obtenerAprobadas(),
    resenasRepository.obtenerPromedio(),
  ]);

  return {
    resenas,
    promedio: promedio.Total > 0 ? Number(promedio.Promedio.toFixed(1)) : null,
    total: promedio.Total,
  };
}

module.exports = { listarConPromedio };
