/**
 * CAPA DE DATOS - Repositorio de Usuarios
 * ---------------------------------------------------------------
 * Consultas a la tabla Usuarios (login del panel admin, H#13) y,
 * desde la migracion de seguridad (H3), todo lo de vigencia de
 * clave, bloqueo por intentos fallidos, recuperacion por correo e
 * historial de claves anteriores.
 */

const { getPool, sql } = require('../config/db');

// Busca un usuario por correo (para el login). Devuelve null si no existe.
async function obtenerPorCorreo(correo) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Correo', sql.NVarChar(150), correo)
    .query(`
      SELECT UsuarioID, Correo, ClaveHash, Rol, FechaCambioClave, IntentosFallidos, BloqueadoHasta,
             CodigoRecuperacion, CodigoRecuperacionExpira, MfaCodigo, MfaCodigoExpira,
             TotpSecret, TotpSecretPendiente, TotpHabilitado
      FROM Usuarios
      WHERE Correo = @Correo
    `);
  return resultado.recordset[0] || null;
}

// Usado por cambiarClaveVencida Y por confirmarMfa/reenviarMfa (H#4):
// por eso trae las mismas columnas de seguridad que obtenerPorCorreo,
// no solo lo basico.
async function obtenerPorId(usuarioId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .query(`
      SELECT UsuarioID, Correo, ClaveHash, Rol, FechaCambioClave, IntentosFallidos, BloqueadoHasta,
             CodigoRecuperacion, CodigoRecuperacionExpira, MfaCodigo, MfaCodigoExpira,
             TotpSecret, TotpSecretPendiente, TotpHabilitado
      FROM Usuarios
      WHERE UsuarioID = @UsuarioID
    `);
  return resultado.recordset[0] || null;
}

// Pone la clave nueva y, de paso, limpia TODO lo relacionado a
// seguridad (intentos fallidos, bloqueo, codigo de recuperacion):
// un cambio de clave exitoso es la forma mas natural de "empezar de
// cero" en todo eso.
async function actualizarClave(usuarioId, claveHash) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .input('ClaveHash', sql.NVarChar(200), claveHash)
    .query(`
      UPDATE Usuarios
      SET ClaveHash = @ClaveHash,
          FechaCambioClave = SYSUTCDATETIME(),
          IntentosFallidos = 0,
          BloqueadoHasta = NULL,
          CodigoRecuperacion = NULL,
          CodigoRecuperacionExpira = NULL,
          MfaCodigo = NULL,
          MfaCodigoExpira = NULL
      WHERE UsuarioID = @UsuarioID
    `);
}

// Suma 1 a los intentos fallidos y devuelve el nuevo total (para que
// el servicio decida si ya toca bloquear la cuenta).
async function incrementarIntentosFallidos(usuarioId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .query(`
      DECLARE @Resultado TABLE (IntentosFallidos INT);
      UPDATE Usuarios
      SET IntentosFallidos = IntentosFallidos + 1
      OUTPUT INSERTED.IntentosFallidos INTO @Resultado
      WHERE UsuarioID = @UsuarioID;
      SELECT * FROM @Resultado;
    `);
  return resultado.recordset[0] ? resultado.recordset[0].IntentosFallidos : 0;
}

async function resetearIntentosFallidos(usuarioId) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .query('UPDATE Usuarios SET IntentosFallidos = 0, BloqueadoHasta = NULL WHERE UsuarioID = @UsuarioID');
}

async function bloquearPorMinutos(usuarioId, minutos) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .input('Minutos', sql.Int, minutos)
    .query('UPDATE Usuarios SET BloqueadoHasta = DATEADD(MINUTE, @Minutos, SYSUTCDATETIME()) WHERE UsuarioID = @UsuarioID');
}

async function guardarCodigoRecuperacion(usuarioId, codigo, minutosExpira) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .input('Codigo', sql.NVarChar(10), codigo)
    .input('Minutos', sql.Int, minutosExpira)
    .query(`
      UPDATE Usuarios
      SET CodigoRecuperacion = @Codigo, CodigoRecuperacionExpira = DATEADD(MINUTE, @Minutos, SYSUTCDATETIME())
      WHERE UsuarioID = @UsuarioID
    `);
}

// ---------- H#4: MFA por correo (codigo de 6 valores, vence rapido) ----------

async function guardarCodigoMfa(usuarioId, codigo, minutosExpira) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .input('Codigo', sql.NVarChar(10), codigo)
    .input('Minutos', sql.Int, minutosExpira)
    .query(`
      UPDATE Usuarios
      SET MfaCodigo = @Codigo, MfaCodigoExpira = DATEADD(MINUTE, @Minutos, SYSUTCDATETIME())
      WHERE UsuarioID = @UsuarioID
    `);
}

async function limpiarCodigoMfa(usuarioId) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .query('UPDATE Usuarios SET MfaCodigo = NULL, MfaCodigoExpira = NULL WHERE UsuarioID = @UsuarioID');
}

// ---------- HU5: Google Authenticator / TOTP opcional por cuenta ----------

// Guarda el secreto recien generado como "pendiente": todavia no
// cuenta como activado hasta que confirmarActivacionTotp verifique el
// primer codigo (ver authService.js).
async function guardarTotpPendiente(usuarioId, secreto) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .input('Secreto', sql.NVarChar(200), secreto)
    .query('UPDATE Usuarios SET TotpSecretPendiente = @Secreto WHERE UsuarioID = @UsuarioID');
}

// Confirma la activacion: el secreto pendiente pasa a ser el de verdad.
async function activarTotp(usuarioId) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .query(`
      UPDATE Usuarios
      SET TotpSecret = TotpSecretPendiente, TotpSecretPendiente = NULL, TotpHabilitado = 1
      WHERE UsuarioID = @UsuarioID
    `);
}

// Apaga TOTP: borra cualquier secreto (activo o pendiente) y vuelve al
// login por correo de HU4.
async function desactivarTotp(usuarioId) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .query('UPDATE Usuarios SET TotpSecret = NULL, TotpSecretPendiente = NULL, TotpHabilitado = 0 WHERE UsuarioID = @UsuarioID');
}

// ---------- H#4: cuentas del panel (crear con clave temporal, listar, eliminar) ----------

async function obtenerTodos() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT UsuarioID, Correo, Rol, FechaCambioClave
    FROM Usuarios
    ORDER BY Correo
  `);
  return resultado.recordset;
}

// FechaCambioClave se manda ya "vencida" a proposito (ver
// usuariosService.crear): asi, en el primer login, el sistema fuerza
// el flujo de clave vencida y la persona tiene que poner su propia
// clave antes de poder usar el panel.
// modificadoPor (H7): el correo del Dueno que crea la cuenta nueva
// (el actor, no el "sujeto" - por eso esta cuenta SI necesita la
// columna ModificadoPor normal, y no solo depender de Correo).
async function crear({ correo, claveHash, rol, fechaCambioClave, modificadoPor }) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Correo', sql.NVarChar(150), correo)
    .input('ClaveHash', sql.NVarChar(200), claveHash)
    .input('Rol', sql.NVarChar(40), rol)
    .input('FechaCambioClave', sql.DateTime2, fechaCambioClave)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Insertado TABLE (UsuarioID INT, Correo NVARCHAR(150), Rol NVARCHAR(40), FechaCambioClave DATETIME2);
      INSERT INTO Usuarios (Correo, ClaveHash, Rol, FechaCambioClave, ModificadoPor)
      OUTPUT INSERTED.UsuarioID, INSERTED.Correo, INSERTED.Rol, INSERTED.FechaCambioClave
      INTO @Insertado
      VALUES (@Correo, @ClaveHash, @Rol, @FechaCambioClave, @ModificadoPor);
      SELECT * FROM @Insertado;
    `);
  return resultado.recordset[0];
}

// H7: dos pasos para que el DELETE quede bien atribuido (ver nota en
// vehiculosRepository.eliminar).
async function eliminar(usuarioId, modificadoPor) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query('UPDATE Usuarios SET ModificadoPor = @ModificadoPor WHERE UsuarioID = @UsuarioID');

  const resultado = await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .query('DELETE FROM Usuarios WHERE UsuarioID = @UsuarioID');
  return resultado.rowsAffected[0] > 0;
}

// H7: se llama en CADA login exitoso del panel (MFA por correo o
// TOTP), justo cuando se emite el token final de sesion - misma idea
// que clientesRepository.actualizarUltimoAcceso.
async function actualizarUltimoAcceso(usuarioId) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .query('UPDATE Usuarios SET FechaUltimoAcceso = SYSUTCDATETIME() WHERE UsuarioID = @UsuarioID');
}

async function contarPorRol(rol) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('Rol', sql.NVarChar(40), rol)
    .query('SELECT COUNT(*) AS Total FROM Usuarios WHERE Rol = @Rol');
  return resultado.recordset[0].Total;
}

async function obtenerHistorialClaves(usuarioId, cantidad) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .input('Cantidad', sql.Int, cantidad)
    .query('SELECT TOP (@Cantidad) ClaveHash FROM UsuariosClaveHistorial WHERE UsuarioID = @UsuarioID ORDER BY FechaCreacion DESC');
  return resultado.recordset.map((fila) => fila.ClaveHash);
}

async function agregarHistorialClave(usuarioId, claveHash) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .input('ClaveHash', sql.NVarChar(200), claveHash)
    .query('INSERT INTO UsuariosClaveHistorial (UsuarioID, ClaveHash) VALUES (@UsuarioID, @ClaveHash)');
}

// Se queda solo con las ultimas "cantidad" filas de historial: si no
// se recortara, la tabla creceria para siempre con cada cambio de clave.
async function limpiarHistorialViejo(usuarioId, cantidad) {
  const pool = await getPool();
  await pool
    .request()
    .input('UsuarioID', sql.Int, usuarioId)
    .input('Cantidad', sql.Int, cantidad)
    .query(`
      DELETE FROM UsuariosClaveHistorial
      WHERE UsuarioID = @UsuarioID
        AND HistorialID NOT IN (
          SELECT TOP (@Cantidad) HistorialID FROM UsuariosClaveHistorial
          WHERE UsuarioID = @UsuarioID ORDER BY FechaCreacion DESC
        )
    `);
}

module.exports = {
  obtenerPorCorreo,
  obtenerPorId,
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
  obtenerTodos,
  crear,
  eliminar,
  contarPorRol,
  obtenerHistorialClaves,
  agregarHistorialClave,
  limpiarHistorialViejo,
};
