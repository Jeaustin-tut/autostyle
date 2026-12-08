/**
 * CAPA DE SERVICIOS (API) - /api/admin/socios (protegido, solo Dueño)
 * ---------------------------------------------------------------
 * Puerta del panel hacia la API de socios hecha en Python. El panel
 * NUNCA le habla directo a Python (esa API no es publica y exige una
 * llave que solo conoce este servidor): le habla a esta ruta, que
 * pide token de sesion + Rol "Dueño" y luego le pasa la peticion a
 * Python por dentro.
 *
 *   GET    /api/admin/socios              lista (?tipo= ?estado= ?buscar=)
 *   GET    /api/admin/socios/tipos        tipos de socio permitidos
 *   POST   /api/admin/socios              crear
 *   PUT    /api/admin/socios/:id          editar
 *   PATCH  /api/admin/socios/:id/estado   activar / desactivar
 *   DELETE /api/admin/socios/:id          eliminar (solo si esta Inactivo)
 */

const express = require('express');
const sociosService = require('../../services/sociosService');
const ValidationError = require('../../services/ValidationError');
const { SociosApiError } = require('../../data/sociosApiClient');
const soloDueno = require('../../middleware/soloDueno');

const router = express.Router();

router.use(soloDueno);

function manejarError(error, res, next) {
  if (error instanceof ValidationError || error instanceof SociosApiError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

router.get('/', async (req, res, next) => {
  try {
    const { tipo, estado, buscar } = req.query;
    res.json(await sociosService.listar({ tipo, estado, buscar }));
  } catch (error) {
    manejarError(error, res, next);
  }
});

// Va ANTES de las rutas con ":id" para que "tipos" no se tome como un id.
router.get('/tipos', async (req, res, next) => {
  try {
    res.json(await sociosService.listarTipos());
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await sociosService.crear(req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    res.json(await sociosService.actualizar(req.params.id, req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.patch('/:id/estado', async (req, res, next) => {
  try {
    const { estado } = req.body || {};
    res.json(await sociosService.cambiarEstado(req.params.id, estado, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await sociosService.eliminar(req.params.id, req.usuario.Correo);
    res.status(204).send();
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
