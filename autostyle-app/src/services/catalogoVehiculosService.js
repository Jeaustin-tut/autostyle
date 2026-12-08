/**
 * CAPA DE NEGOCIO - Catalogo de vehiculos (marca -> modelo -> año)
 * ---------------------------------------------------------------
 * Sirve las listas de cada nivel con una cache en memoria: el
 * catalogo casi no cambia, asi que despues de la primera consulta las
 * siguientes ni tocan la base de datos.
 *
 * Los años NO se guardan uno por uno: cada modelo guarda desde que año
 * hasta que año se produjo (AnioDesde / AnioHasta, y AnioHasta NULL =
 * "todavia se vende"). La lista de años se arma aqui a partir de esos
 * dos valores, del mas nuevo al mas viejo.
 */

const catalogoRepository = require('../data/catalogoVehiculosRepository');
const ValidationError = require('./ValidationError');

const VIDA_CACHE_MS = 6 * 60 * 60 * 1000; // 6 horas
const cache = new Map(); // llave -> { valor, expira }

async function conCache(llave, cargar) {
  const guardado = cache.get(llave);
  if (guardado && guardado.expira > Date.now()) return guardado.valor;
  const valor = await cargar();
  cache.set(llave, { valor, expira: Date.now() + VIDA_CACHE_MS });
  return valor;
}

function entero(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function listarMarcas() {
  return conCache('marcas', () => catalogoRepository.obtenerMarcas());
}

async function listarModelos(marcaId) {
  const id = entero(marcaId);
  if (!id) throw new ValidationError({ marca: 'La marca no es valida.' });
  if (!(await conCache(`marca:${id}`, () => catalogoRepository.marcaExiste(id)))) {
    throw new ValidationError({ marca: 'Esa marca no existe.' });
  }
  return conCache(`modelos:${id}`, () => catalogoRepository.obtenerModelosPorMarca(id));
}

// Los años en que existio el modelo, del mas nuevo al mas viejo.
async function listarAnios(modeloId) {
  const id = entero(modeloId);
  if (!id) throw new ValidationError({ modelo: 'El modelo no es valido.' });
  const modelo = await conCache(`modelo:${id}`, () => catalogoRepository.obtenerModeloPorId(id));
  if (!modelo) throw new ValidationError({ modelo: 'Ese modelo no existe.' });

  const hasta = modelo.AnioHasta || new Date().getFullYear();
  const anios = [];
  for (let anio = hasta; anio >= modelo.AnioDesde; anio -= 1) anios.push(anio);
  return anios;
}

module.exports = { listarMarcas, listarModelos, listarAnios };
