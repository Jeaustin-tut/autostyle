/**
 * CAPA DE DATOS - Repositorio de Clientes (H#16)
 * ---------------------------------------------------------------
 * H6: Telefono y Direccion se guardan CIFRADOS en la base (ver
 * services/cifrado.js). Este archivo es el UNICO lugar que los lee o
 * los escribe directo contra la tabla Clientes, asi que es el unico
 * lugar que tiene que cifrar/descifrar: el resto de la app (servicio,
 * rutas, frontend) sigue viendo el telefono/direccion en texto plano
 * como siempre, sin saber que por debajo estan cifrados.
 */

const { getPool, sql } = require('../config/db');
const cifrado = require('../services/cifrado');

// Descifra Telefono/Direccion de una fila de Clientes (si vienen en
// el resultado). No falla si la fila no trae esas columnas (ej.
// obtenerPorEmail no trae Direccion).
function descifrarFila(fila) {
  if (!fila) return fila;
  if ('Telefono' in fila) fila.Telefono = cifrado.desencriptar(fila.Telefono);
  if ('Direccion' in fila) fila.Direccion = cifrado.desencriptar(fila.Direccion);
  return fila;
}

async function obtenerTodos() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT ClienteID, Nombre, Telefono, Email, Direccion, FechaRegistro, EsInvitado
    FROM Clientes
    ORDER BY Nombre
  `);
  return resultado.recordset.map(descifrarFila);
}

// Usada tambien por cambiarClaveVencida y confirmarMfa/reenviarMfa
// (H#4): por eso trae las mismas columnas de seguridad que
// obtenerPorEmail, no solo lo basico.
async function obtenerPorId(clienteId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .query(`
      SELECT ClienteID, Nombre, Telefono, Email, Direccion, FechaRegistro, EsInvitado,
             ClaveHash, FechaCambioClave, IntentosFallidos, BloqueadoHasta,
             CodigoRecuperacion, CodigoRecuperacionExpira, MfaCodigo, MfaCodigoExpira,
             TotpSecret, TotpSecretPendiente, TotpHabilitado
      FROM Clientes WHERE ClienteID = @ClienteID
    `);
  return descifrarFila(resultado.recordset[0] || null);
}

// Usado por el login de clientes (H#21): busca por correo e incluye
// ClaveHash + lo de seguridad (H3), que las demas consultas de arriba
// a proposito no traen.
async function obtenerPorEmail(email) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Email', sql.NVarChar(150), email)
    .query(`
      SELECT ClienteID, Nombre, Telefono, Email, ClaveHash, EsInvitado,
             FechaCambioClave, IntentosFallidos, BloqueadoHasta,
             CodigoRecuperacion, CodigoRecuperacionExpira, MfaCodigo, MfaCodigoExpira,
             TotpSecret, TotpSecretPendiente, TotpHabilitado
      FROM Clientes WHERE Email = @Email
    `);
  return descifrarFila(resultado.recordset[0] || null);
}

// ---------- seguridad (H3): vigencia, bloqueo, recuperacion, historial ----------

async function actualizarClave(clienteId, claveHash) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('ClaveHash', sql.NVarChar(200), claveHash)
    .query(`
      UPDATE Clientes
      SET ClaveHash = @ClaveHash,
          FechaCambioClave = SYSUTCDATETIME(),
          IntentosFallidos = 0,
          BloqueadoHasta = NULL,
          CodigoRecuperacion = NULL,
          CodigoRecuperacionExpira = NULL,
          MfaCodigo = NULL,
          MfaCodigoExpira = NULL
      WHERE ClienteID = @ClienteID
    `);
}

async function incrementarIntentosFallidos(clienteId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .query(`
      DECLARE @Resultado TABLE (IntentosFallidos INT);
      UPDATE Clientes
      SET IntentosFallidos = IntentosFallidos + 1
      OUTPUT INSERTED.IntentosFallidos INTO @Resultado
      WHERE ClienteID = @ClienteID;
      SELECT * FROM @Resultado;
    `);
  return resultado.recordset[0] ? resultado.recordset[0].IntentosFallidos : 0;
}

async function resetearIntentosFallidos(clienteId) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .query('UPDATE Clientes SET IntentosFallidos = 0, BloqueadoHasta = NULL WHERE ClienteID = @ClienteID');
}

async function bloquearPorMinutos(clienteId, minutos) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('Minutos', sql.Int, minutos)
    .query('UPDATE Clientes SET BloqueadoHasta = DATEADD(MINUTE, @Minutos, SYSUTCDATETIME()) WHERE ClienteID = @ClienteID');
}

async function guardarCodigoRecuperacion(clienteId, codigo, minutosExpira) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('Codigo', sql.NVarChar(10), codigo)
    .input('Minutos', sql.Int, minutosExpira)
    .query(`
      UPDATE Clientes
      SET CodigoRecuperacion = @Codigo, CodigoRecuperacionExpira = DATEADD(MINUTE, @Minutos, SYSUTCDATETIME())
      WHERE ClienteID = @ClienteID
    `);
}

// ---------- H#4: MFA por correo (codigo de 6 valores, vence rapido) ----------

async function guardarCodigoMfa(clienteId, codigo, minutosExpira) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('Codigo', sql.NVarChar(10), codigo)
    .input('Minutos', sql.Int, minutosExpira)
    .query(`
      UPDATE Clientes
      SET MfaCodigo = @Codigo, MfaCodigoExpira = DATEADD(MINUTE, @Minutos, SYSUTCDATETIME())
      WHERE ClienteID = @ClienteID
    `);
}

async function limpiarCodigoMfa(clienteId) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .query('UPDATE Clientes SET MfaCodigo = NULL, MfaCodigoExpira = NULL WHERE ClienteID = @ClienteID');
}

// ---------- HU5: Google Authenticator / TOTP opcional por cuenta ----------

async function guardarTotpPendiente(clienteId, secreto) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('Secreto', sql.NVarChar(200), secreto)
    .query('UPDATE Clientes SET TotpSecretPendiente = @Secreto WHERE ClienteID = @ClienteID');
}

async function activarTotp(clienteId) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .query(`
      UPDATE Clientes
      SET TotpSecret = TotpSecretPendiente, TotpSecretPendiente = NULL, TotpHabilitado = 1
      WHERE ClienteID = @ClienteID
    `);
}

async function desactivarTotp(clienteId) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .query('UPDATE Clientes SET TotpSecret = NULL, TotpSecretPendiente = NULL, TotpHabilitado = 0 WHERE ClienteID = @ClienteID');
}

async function obtenerHistorialClaves(clienteId, cantidad) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('Cantidad', sql.Int, cantidad)
    .query('SELECT TOP (@Cantidad) ClaveHash FROM ClientesClaveHistorial WHERE ClienteID = @ClienteID ORDER BY FechaCreacion DESC');
  return resultado.recordset.map((fila) => fila.ClaveHash);
}

async function agregarHistorialClave(clienteId, claveHash) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('ClaveHash', sql.NVarChar(200), claveHash)
    .query('INSERT INTO ClientesClaveHistorial (ClienteID, ClaveHash) VALUES (@ClienteID, @ClaveHash)');
}

async function limpiarHistorialViejo(clienteId, cantidad) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('Cantidad', sql.Int, cantidad)
    .query(`
      DELETE FROM ClientesClaveHistorial
      WHERE ClienteID = @ClienteID
        AND HistorialID NOT IN (
          SELECT TOP (@Cantidad) HistorialID FROM ClientesClaveHistorial
          WHERE ClienteID = @ClienteID ORDER BY FechaCreacion DESC
        )
    `);
}

// modificadoPor (H7): quien crea el cliente. Puede ser el propio
// correo del cliente (auto-registro), el del invitado o una etiqueta
// "Invitado: <nombre>" si no dejo correo (checkout de invitado), o el
// correo del dueno/empleado si lo crea desde el panel.
async function crear({ nombre, telefono, email, direccion, claveHash, esInvitado, modificadoPor }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Nombre', sql.NVarChar(150), nombre)
    .input('Telefono', sql.NVarChar(200), cifrado.encriptar(telefono))
    .input('Email', sql.NVarChar(150), email || null)
    .input('Direccion', sql.NVarChar(500), cifrado.encriptar(direccion || null))
    .input('ClaveHash', sql.NVarChar(200), claveHash || null)
    .input('EsInvitado', sql.Bit, esInvitado === undefined ? true : esInvitado)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Insertado TABLE (
        ClienteID INT, Nombre NVARCHAR(150), Telefono NVARCHAR(200), Email NVARCHAR(150),
        Direccion NVARCHAR(500), FechaRegistro DATETIME2, EsInvitado BIT
      );
      INSERT INTO Clientes (Nombre, Telefono, Email, Direccion, ClaveHash, EsInvitado, ModificadoPor)
      OUTPUT INSERTED.ClienteID, INSERTED.Nombre, INSERTED.Telefono, INSERTED.Email, INSERTED.Direccion, INSERTED.FechaRegistro, INSERTED.EsInvitado
      INTO @Insertado
      VALUES (@Nombre, @Telefono, @Email, @Direccion, @ClaveHash, @EsInvitado, @ModificadoPor);
      SELECT * FROM @Insertado;
    `);
  return descifrarFila(resultado.recordset[0]);
}

async function actualizar(clienteId, { nombre, telefono, email, direccion, modificadoPor }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('Nombre', sql.NVarChar(150), nombre)
    .input('Telefono', sql.NVarChar(200), cifrado.encriptar(telefono))
    .input('Email', sql.NVarChar(150), email || null)
    .input('Direccion', sql.NVarChar(500), cifrado.encriptar(direccion || null))
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Actualizado TABLE (
        ClienteID INT, Nombre NVARCHAR(150), Telefono NVARCHAR(200), Email NVARCHAR(150),
        Direccion NVARCHAR(500), FechaRegistro DATETIME2, EsInvitado BIT
      );
      UPDATE Clientes
      SET Nombre = @Nombre, Telefono = @Telefono, Email = @Email, Direccion = @Direccion,
          ModificadoPor = @ModificadoPor
      OUTPUT INSERTED.ClienteID, INSERTED.Nombre, INSERTED.Telefono, INSERTED.Email, INSERTED.Direccion, INSERTED.FechaRegistro, INSERTED.EsInvitado
      INTO @Actualizado
      WHERE ClienteID = @ClienteID;
      SELECT * FROM @Actualizado;
    `);
  return descifrarFila(resultado.recordset[0] || null);
}

// H7: dos pasos para que el DELETE quede bien atribuido (ver nota en
// vehiculosRepository.eliminar) - primero se guarda ModificadoPor,
// luego se borra de verdad.
async function eliminar(clienteId, modificadoPor) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query('UPDATE Clientes SET ModificadoPor = @ModificadoPor WHERE ClienteID = @ClienteID');

  const resultado = await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .query('DELETE FROM Clientes WHERE ClienteID = @ClienteID');
  return resultado.rowsAffected[0] > 0;
}

// H7: se llama en CADA login exitoso (tanto el flujo de MFA por
// correo de HU4 como el de Google Authenticator de HU5), justo
// cuando se emite el token final de sesion. Le da al trigger de
// Bitacora una señal uniforme de "este login se completo" sin
// importar por cual camino paso.
async function actualizarUltimoAcceso(clienteId) {
  const pool = await getPool();
  await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .query('UPDATE Clientes SET FechaUltimoAcceso = SYSUTCDATETIME() WHERE ClienteID = @ClienteID');
}

module.exports = {
  obtenerTodos,
  obtenerPorId,
  obtenerPorEmail,
  crear,
  actualizar,
  eliminar,
  actualizarClave,
  incrementarIntentosFallidos,
  resetearIntentosFallidos,
  bloquearPorMinutos,
  guardarCodigoRecuperacion,
  guardarCodigoMfa,
  limpiarCodigoMfa,
  guardarTotpPendiente,
  activarTotp,
  desactivarTotp,
  actualizarUltimoAcceso,
  obtenerHistorialClaves,
  agregarHistorialClave,
  limpiarHistorialViejo,
};
