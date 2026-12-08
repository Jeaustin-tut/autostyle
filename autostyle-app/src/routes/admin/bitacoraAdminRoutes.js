
const express = require('express');
const bitacoraService = require('../../services/bitacoraService');
const soloDueno = require('../../middleware/soloDueno');

const router = express.Router();

router.use(soloDueno);

// GET /api/admin/bitacora?tabla=&accion=&desde=&hasta=&pagina=
router.get('/', async (req, res, next) => {
  try {
    res.json(await bitacoraService.listar(req.query || {}));
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/bitacora/filtros -> las tablas/acciones que existen hoy en la Bitacora
router.get('/filtros', async (req, res, next) => {
  try {
    res.json(await bitacoraService.obtenerOpcionesFiltro());
  } catch (error) {
    next(error);
  }
});

module.exports = router;
