
function soloLecturaParaEmpleado(req, res, next) {
  const esLectura = req.method === 'GET';
  if (!esLectura && req.usuario.Rol !== 'Dueño') {
    return res.status(403).json({ mensaje: 'Solo el dueño puede hacer esto.' });
  }
  next();
}

module.exports = soloLecturaParaEmpleado;
