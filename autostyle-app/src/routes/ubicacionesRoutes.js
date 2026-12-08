/**
 * CAPA DE SERVICIOS (API) - /api/ubicaciones
 * ---------------------------------------------------------------

 */

const express = require('express');
const ubicacionesService = require('../services/ubicacionesService');
const ValidationError = require('../services/ValidationError');

const router = express.Router();

function conCacheDeNavegador(res) {
  res.set('Cache-Control', 'public, max-age=86400');
}

function manejarError(error, res, next) {
  if (error instanceof ValidationError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

router.get('/paises', async (req, res, next) => {
  try {
    const paises = await ubicacionesService.listarPaises();
    conCacheDeNavegador(res);
    res.json(paises);
  } catch (error) {
    next(error);
  }
});

router.get('/paises/:paisId/divisiones', async (req, res, next) => {
  try {
    const resultado = await ubicacionesService.listarNivel1(req.params.paisId);
    conCacheDeNavegador(res);
    res.json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.get('/:padreId/hijos', async (req, res, next) => {
  try {
    const hijos = await ubicacionesService.listarHijos(req.params.padreId);
    conCacheDeNavegador(res);
    res.json(hijos);
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
