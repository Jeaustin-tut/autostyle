/**
 * MIDDLEWARE - Verificacion de sesion de cliente (H#21)
 * ---------------------------------------------------------------

 */

const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../services/clienteAuthService');

function verificarTokenCliente(req, res, next) {
  const encabezado = req.headers.authorization || '';
  const [tipo, token] = encabezado.split(' ');

  if (tipo !== 'Bearer' || !token) {
    return res.status(401).json({ mensaje: 'Debes iniciar sesion para continuar.' });
  }

  try {
    const decodificado = jwt.verify(token, JWT_SECRET);
    if (decodificado.tipo !== 'Cliente') {
      return res.status(401).json({ mensaje: 'Tu sesion no es valida o ya vencio, inicia sesion de nuevo.' });
    }
    req.cliente = decodificado;
    next();
  } catch (error) {
    return res.status(401).json({ mensaje: 'Tu sesion no es valida o ya vencio, inicia sesion de nuevo.' });
  }
}

module.exports = verificarTokenCliente;
