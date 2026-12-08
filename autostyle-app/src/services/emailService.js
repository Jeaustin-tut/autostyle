

let nodemailer;
try {
  // eslint-disable-next-line global-require
  nodemailer = require('nodemailer');
} catch (error) {
  nodemailer = null; // todavia no se corrio "npm install nodemailer"
}

let transportador = null;

function smtpConfigurado() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function obtenerTransportador() {
  if (transportador) return transportador;
  transportador = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465, // 465 = SSL directo, 587 = STARTTLS
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transportador;
}

// enviarCorreo({ para, asunto, texto, html })
async function enviarCorreo({ para, asunto, texto, html }) {
  if (!nodemailer || !smtpConfigurado()) {
    // Respaldo para desarrollo: no truena, solo avisa por consola.
    console.log('--------------------------------------------------');
    console.log('[emailService] SMTP no configurado (o falta "npm install nodemailer").');
    console.log(`[emailService] Esto es lo que se HUBIERA mandado a: ${para}`);
    console.log(`[emailService] Asunto: ${asunto}`);
    console.log(`[emailService] Contenido:\n${texto}`);
    console.log('--------------------------------------------------');
    return { simulado: true };
  }

  const info = await obtenerTransportador().sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: para,
    subject: asunto,
    text: texto,
    html: html || undefined,
  });
  return { simulado: false, mensajeId: info.messageId };
}

module.exports = { enviarCorreo };
