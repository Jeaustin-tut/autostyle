/**
 * CAPA DE SERVICIOS - cifrado de datos sensibles en la base (H6)
 * ---------------------------------------------------------------
 * AES-256-GCM con el modulo nativo 'crypto' de Node: no hace falta
 * ningun paquete nuevo de npm. La llave sale de
 * process.env.ENCRYPTION_KEY, que tiene que ser un valor de 32 bytes
 * en base64 (ver las instrucciones finales de como generarla y
 * donde ponerla, igual que JWT_SECRET o los SMTP_*).
 *
 * Cada valor cifrado se guarda como UN SOLO string en la base,
 * empacando iv + authTag + texto cifrado, todo en base64 y separado
 * por ":" -> "iv:authTag:cifrado". Asi no hace falta ninguna columna
 * extra para guardar el iv o el tag (solo hay que ampliar el ancho
 * de la columna, ver sql/migracion_cifrado.sql).
 */

const crypto = require('crypto');

const ALGORITMO = 'aes-256-gcm';
const LONGITUD_IV = 12; // 12 bytes es lo recomendado para GCM

function obtenerLlave() {
  const llaveBase64 = process.env.ENCRYPTION_KEY;
  if (!llaveBase64) {
    throw new Error('Falta ENCRYPTION_KEY en las variables de entorno (ver las instrucciones de H6).');
  }
  const llave = Buffer.from(llaveBase64, 'base64');
  if (llave.length !== 32) {
    throw new Error('ENCRYPTION_KEY debe ser una llave de 32 bytes en base64.');
  }
  return llave;
}

// null/undefined/'' se devuelven tal cual (un campo opcional vacio
// sigue quedando vacio en la base, no hay nada que cifrar).
function encriptar(textoPlano) {
  if (textoPlano === null || textoPlano === undefined || textoPlano === '') return textoPlano;

  const llave = obtenerLlave();
  const iv = crypto.randomBytes(LONGITUD_IV);
  const cifrador = crypto.createCipheriv(ALGORITMO, llave, iv);
  const cifrado = Buffer.concat([cifrador.update(String(textoPlano), 'utf8'), cifrador.final()]);
  const authTag = cifrador.getAuthTag();

  return `${iv.toString('base64')}:${authTag.toString('base64')}:${cifrado.toString('base64')}`;
}

// Si el valor no tiene el formato "iv:authTag:cifrado" (por ejemplo,
// una fila vieja que quedo en texto plano porque todavia no se corria
// el script de migracion de datos existentes), lo devuelve tal cual
// en vez de fallar: asi nunca se cae una pantalla por una fila sin
// migrar o con un valor invalido.
function desencriptar(textoCifrado) {
  if (textoCifrado === null || textoCifrado === undefined || textoCifrado === '') return textoCifrado;

  const partes = String(textoCifrado).split(':');
  if (partes.length !== 3) return textoCifrado;

  try {
    const [ivB64, authTagB64, cifradoB64] = partes;
    const llave = obtenerLlave();
    const descifrador = crypto.createDecipheriv(ALGORITMO, llave, Buffer.from(ivB64, 'base64'));
    descifrador.setAuthTag(Buffer.from(authTagB64, 'base64'));
    const descifrado = Buffer.concat([descifrador.update(Buffer.from(cifradoB64, 'base64')), descifrador.final()]);
    return descifrado.toString('utf8');
  } catch (error) {
    // Dato corrupto, o cifrado con otra llave: no tumbar la pantalla,
    // solo devolver el valor crudo (se va a ver raro, pero no truena
    // el resto de la respuesta).
    console.error('No se pudo desencriptar un valor:', error.message);
    return textoCifrado;
  }
}

module.exports = { encriptar, desencriptar };
