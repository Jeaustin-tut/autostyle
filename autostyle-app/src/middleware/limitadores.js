/**
 * MIDDLEWARE - limites de peticiones por IP (H8: seguridad de APIs)
 * ---------------------------------------------------------------
 */

const rateLimit = require('express-rate-limit');

// Login, MFA y clave vencida: lo mas sensible (adivinar una clave o
// un codigo de 6 caracteres). 10 intentos por IP cada 15 minutos.
const limitadorLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { mensaje: 'Demasiados intentos desde esta conexión. Espera unos minutos e intenta de nuevo.' },
});

// Recuperacion de clave: igual de sensible (tambien es adivinar un
// codigo), un poco mas permisivo porque alguien real puede reintentar
// el formulario varias veces de buena fe (se le equivoco el codigo,
// pidio uno nuevo, etc).
const limitadorRecuperacion = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { mensaje: 'Demasiadas solicitudes desde esta conexión. Espera unos minutos e intenta de nuevo.' },
});

// Red floja sobre TODA la API, como ultima linea de defensa contra
// trafico masivo (no deberia afectar el uso normal del sitio).
const limitadorGeneral = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = { limitadorLogin, limitadorRecuperacion, limitadorGeneral };
