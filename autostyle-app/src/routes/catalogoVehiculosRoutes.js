/**
 * CAPA DE SERVICIOS (API) - /api/catalogo-vehiculos
 * ---------------------------------------------------------------
 */

const express = require('express');
const catalogoService = require('../services/catalogoVehiculosService');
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

router.get('/marcas', async (req, res, next) => {
  try {
    const marcas = await catalogoService.listarMarcas();
    conCacheDeNavegador(res);
    res.json(marcas);
  } catch (error) {
    next(error);
  }
});

router.get('/marcas/:marcaId/modelos', async (req, res, next) => {
  try {
    const modelos = await catalogoService.listarModelos(req.params.marcaId);
    conCacheDeNavegador(res);
    res.json(modelos);
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.get('/modelos/:modeloId/anios', async (req, res, next) => {
  try {
    const anios = await catalogoService.listarAnios(req.params.modeloId);
    conCacheDeNavegador(res);
    res.json(anios);
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
