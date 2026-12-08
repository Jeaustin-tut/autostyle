/**
 * MIDDLEWARE - solo el Rol "Dueño" (H6: autorizacion)
 * ---------------------------------------------------------------
 */
function soloDueno(req, res, next) {
  if (req.usuario.Rol !== 'Dueño') {
    return res.status(403).json({ mensaje: 'Solo el dueño puede hacer esto.' });
  }
  next();
}

module.exports = soloDueno;
