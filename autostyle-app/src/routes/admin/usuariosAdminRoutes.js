/**
 * CAPA DE SERVICIOS (API) - /api/admin/usuarios (protegido, H#4)
 * ---------------------------------------------------------------
 * Cuentas del panel (Usuarios), no confundir con /api/admin/clientes
 * (los clientes del sitio publico). H6: esta ruta queda exclusiva
 * para el Rol "Dueño" por completo, incluyendo poder ver la lista
 * (antes, en H#4, cualquier cuenta logueada la podia ver).
 */

const express = require('express');
const usuariosService = require('../../services/usuariosService');
const ValidationError = require('../../services/ValidationError');
const soloDueno = require('../../middleware/soloDueno');

const router = express.Router();

router.use(soloDueno);

function manejarError(error, res, next) {
  if (error instanceof ValidationError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

router.get('/', async (req, res, next) => {
  try {
    res.json(await usuariosService.listar());
  } catch (error) {
    next(error);
  }
});

// Devuelve { usuario, claveTemporal }: la claveTemporal solo se manda
// UNA VEZ en esta respuesta, nunca se vuelve a poder consultar.
router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await usuariosService.crear(req.body || {}, req.usuario.Correo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await usuariosService.eliminar(Number(req.params.id), req.usuario.UsuarioID, req.usuario.Correo);
    res.status(204).send();
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
