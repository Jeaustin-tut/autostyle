
const ValidationError = require('./ValidationError');

// ---------- constantes de la politica (H2) ----------

const VIGENCIA_DIAS = 90; // cada cuanto "vence" una clave y toca cambiarla
const MAX_INTENTOS_FALLIDOS = 5; // intentos de login antes de bloquear (H3)
const MINUTOS_BLOQUEO = 15; // cuanto dura el bloqueo temporal (H3)
const CLAVES_A_RECORDAR = 10; // no se puede repetir ninguna de las ultimas N
const MFA_MINUTOS = 2; // H#4: cuanto dura el codigo de MFA que se manda al correo

// ---------- requisitos de la clave (HU1) ----------
// id: se usa en el HTML como data-requisito="id" para pintar el check.
// etiqueta: el texto que lee la persona.
// prueba: funcion que recibe la clave y dice si la cumple.
const REQUISITOS = [
  { id: 'longitud', etiqueta: 'Tiene al menos 14 caracteres', prueba: (c) => c.length >= 14 },
  { id: 'mayuscula', etiqueta: 'Contiene al menos una letra MAYÚSCULA', prueba: (c) => /[A-Z]/.test(c) },
  { id: 'minuscula', etiqueta: 'Contiene al menos una letra minúscula', prueba: (c) => /[a-z]/.test(c) },
  { id: 'numero', etiqueta: 'Contiene al menos un número', prueba: (c) => /[0-9]/.test(c) },
  { id: 'simbolo', etiqueta: 'Contiene al menos un carácter especial (ej. !@#$%)', prueba: (c) => /[^A-Za-z0-9]/.test(c) },
];

// Devuelve el estado de cada requisito para una clave (lo usa el
// checklist en vivo del frontend, pero tambien sirve para validar).
function evaluarClave(clave) {
  const texto = clave || '';
  return REQUISITOS.map((r) => ({ id: r.id, etiqueta: r.etiqueta, cumple: r.prueba(texto) }));
}

// Lanza ValidationError si la clave no cumple TODOS los requisitos.
// campo: el nombre que debe llevar el error (para que el formulario
// pinte el mensaje justo debajo del campo correcto).
function validarPoliticaClave(clave, campo = 'claveNueva') {
  const evaluacion = evaluarClave(clave);
  const faltantes = evaluacion.filter((r) => !r.cumple);
  if (faltantes.length > 0) {
    throw new ValidationError({ [campo]: `La clave no cumple: ${faltantes.map((r) => r.etiqueta.toLowerCase()).join('; ')}.` });
  }
}

// ---------- H#4: clave temporal (al crear una cuenta nueva del panel) ----------
// Se usa cuando el DUEÑO crea una cuenta de empleado: nadie le escribe
// la clave a mano (eso casi siempre termina en algo debil y repetido,
// tipo "Temporal123!"), el sistema genera una al azar que YA cumple
// todos los REQUISITOS de arriba. El empleado la recibe una sola vez
// y el sistema lo obliga a cambiarla en su primer login (ver
// usuariosService.crear, que manda FechaCambioClave ya vencida).
const MAYUSCULAS_TEMP = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // sin I/O, para que no se confunda al leerla
const MINUSCULAS_TEMP = 'abcdefghijkmnopqrstuvwxyz'; // sin l
const NUMEROS_TEMP = '23456789'; // sin 0/1
const SIMBOLOS_TEMP = '!@#$%&*?';
const TODOS_TEMP = MAYUSCULAS_TEMP + MINUSCULAS_TEMP + NUMEROS_TEMP + SIMBOLOS_TEMP;

function elegirAlAzar(alfabeto) {
  return alfabeto[Math.floor(Math.random() * alfabeto.length)];
}

function generarClaveTemporal(longitud = 16) {
  const obligatorios = [
    elegirAlAzar(MAYUSCULAS_TEMP),
    elegirAlAzar(MINUSCULAS_TEMP),
    elegirAlAzar(NUMEROS_TEMP),
    elegirAlAzar(SIMBOLOS_TEMP),
  ];
  const resto = [];
  for (let i = obligatorios.length; i < longitud; i += 1) {
    resto.push(elegirAlAzar(TODOS_TEMP));
  }
  const caracteres = obligatorios.concat(resto);

  // Fisher-Yates: si no se mezcla, los 4 obligatorios siempre quedan
  // al inicio y la clave se ve menos aleatoria de lo que en realidad es.
  for (let i = caracteres.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [caracteres[i], caracteres[j]] = [caracteres[j], caracteres[i]];
  }
  return caracteres.join('');
}

module.exports = {
  VIGENCIA_DIAS,
  MAX_INTENTOS_FALLIDOS,
  MINUTOS_BLOQUEO,
  CLAVES_A_RECORDAR,
  MFA_MINUTOS,
  REQUISITOS,
  evaluarClave,
  validarPoliticaClave,
  generarClaveTemporal,
};
