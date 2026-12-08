/**
 * CAPA DE SERVICIOS (API) - /api/pedidos (H#22, H#23)
 * ---------------------------------------------------------------
 * A diferencia de las demas rutas, esta mezcla publico y protegido
 * en el mismo archivo:

 */

const express = require('express');
const jwt = require('jsonwebtoken');
const pedidosService = require('../services/pedidosService');
const { JWT_SECRET } = require('../services/clienteAuthService');
const ValidationError = require('../services/ValidationError');

const router = express.Router();

function manejarError(error, res, next) {
  if (error instanceof ValidationError) {
    return res.status(error.status || 400).json({ mensaje: error.message, campos: error.campos });
  }
  next(error);
}

// A diferencia del middleware de clientes (clienteAuth.js), esta NO
// corta la peticion si no hay token: solo intenta identificar al
// cliente si manda uno, porque esta ruta debe seguir funcionando
// para invitados sin cuenta.
function intentarIdentificarCliente(req) {
  const encabezado = req.headers.authorization || '';
  const [tipo, token] = encabezado.split(' ');
  if (tipo !== 'Bearer' || !token) return null;
  try {
    const decodificado = jwt.verify(token, JWT_SECRET);
    return decodificado.tipo === 'Cliente' ? decodificado : null;
  } catch (error) {
    return null;
  }
}

function requerirClienteLogueado(req, res, next) {
  const cliente = intentarIdentificarCliente(req);
  if (!cliente) {
    return res.status(401).json({ mensaje: 'Debes iniciar sesion para ver tus pedidos.' });
  }
  req.cliente = cliente;
  next();
}

// POST /api/pedidos -> crea el pedido (logueado o invitado)
router.post('/', async (req, res, next) => {
  try {
    const clienteAutenticado = intentarIdentificarCliente(req);
    const resultado = await pedidosService.crear(req.body || {}, clienteAutenticado);
    res.status(201).json(resultado);
  } catch (error) {
    manejarError(error, res, next);
  }
});

// GET /api/pedidos/mis -> solo del cliente logueado
router.get('/mis', requerirClienteLogueado, async (req, res, next) => {
  try {
    res.json(await pedidosService.listarMios(req.cliente.ClienteID));
  } catch (error) {
    next(error);
  }
});

// GET /api/pedidos/rastrear/:codigo -> publico, para invitados
router.get('/rastrear/:codigo', async (req, res, next) => {
  try {
    res.json(await pedidosService.rastrearPorCodigo(req.params.codigo));
  } catch (error) {
    manejarError(error, res, next);
  }
});

module.exports = router;
