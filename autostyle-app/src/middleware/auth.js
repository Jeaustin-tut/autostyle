/**
 * MIDDLEWARE - Verificacion de sesion del panel admin (H#13)

 */

const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../services/authService');

function verificarToken(req, res, next) {
  const encabezado = req.headers.authorization || '';
  const [tipo, token] = encabezado.split(' ');

  if (tipo !== 'Bearer' || !token) {
    return res.status(401).json({ mensaje: 'Debes iniciar sesion para continuar.' });
  }

  try {
    const decodificado = jwt.verify(token, JWT_SECRET);
    // H3: el token "temporal" que se entrega cuando la clave vencio
    // (ver authService.cambiarClaveVencida) SOLO sirve para cambiar la
    // clave, no para entrar al panel. Un token de acceso normal nunca
    // trae "tipo", asi que si lo trae, no es valido aqui.
    if (decodificado.tipo) {
      return res.status(401).json({ mensaje: 'Tu sesion no es valida o ya vencio, inicia sesion de nuevo.' });
    }
    req.usuario = decodificado;
    next();
  } catch (error) {
    return res.status(401).json({ mensaje: 'Tu sesion no es valida o ya vencio, inicia sesion de nuevo.' });
  }
}

module.exports = verificarToken;
