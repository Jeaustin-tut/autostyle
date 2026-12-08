const seccionesRepository = require('../data/seccionesRepository');
const ValidationError = require('./ValidationError');

const PATRON_SLUG = /^[a-z0-9-]+$/;

function validar(datos) {
  const campos = {};
  const nombre = (datos.nombre || '').trim();
  const slug = (datos.slug || '').trim().toLowerCase();
  const orden = Number.isFinite(Number(datos.orden)) ? Number(datos.orden) : 0;
  const visible = datos.visible === undefined ? true : Boolean(datos.visible);

  if (!nombre) campos.nombre = 'El nombre es obligatorio.';
  if (!slug) {
    campos.slug = 'El slug es obligatorio.';
  } else if (!PATRON_SLUG.test(slug)) {
    campos.slug = 'El slug solo puede tener minusculas, numeros y guiones (ej. "sobre-nosotros").';
  }

  if (Object.keys(campos).length > 0) {
    throw new ValidationError(campos);
  }

  return { nombre, slug, orden, visible };
}

async function listarVisibles() {
  return seccionesRepository.obtenerVisibles();
}

async function listarTodas() {
  return seccionesRepository.obtenerTodas();
}

async function crear(datos) {
  const limpio = validar(datos);
  try {
    return await seccionesRepository.crear(limpio);
  } catch (error) {
    if (String(error.message || '').includes('UNIQUE')) {
      throw new ValidationError({ slug: 'Ya existe una seccion con ese slug.' });
    }
    throw error;
  }
}

async function actualizar(seccionId, datos) {
  const limpio = validar(datos);
  const existente = await seccionesRepository.obtenerPorId(seccionId);
  if (!existente) throw new ValidationError({ seccionId: 'Esa seccion no existe.' });

  try {
    return await seccionesRepository.actualizar(seccionId, limpio);
  } catch (error) {
    if (String(error.message || '').includes('UNIQUE')) {
      throw new ValidationError({ slug: 'Ya existe una seccion con ese slug.' });
    }
    throw error;
  }
}

async function eliminar(seccionId) {
  const existente = await seccionesRepository.obtenerPorId(seccionId);
  if (!existente) throw new ValidationError({ seccionId: 'Esa seccion no existe.' });
  return seccionesRepository.eliminar(seccionId);
}

module.exports = { listarVisibles, listarTodas, crear, actualizar, eliminar };
