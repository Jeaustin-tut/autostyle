/* ============================================================
   Resetea (o crea si no existe) el usuario admin del panel con
   credenciales conocidas:

     Correo: admin@autostyle.com
     Clave:  admin123

   La clave de abajo ya esta encriptada con bcrypt (nunca se guarda
   en texto plano) - representa exactamente "admin123".

   Ademas de la clave, esto limpia TODO lo de seguridad que se le
   pudo haber quedado pegado a esta cuenta de probar la app (cuenta
   bloqueada por intentos fallidos, Google Authenticator activado sin
   el celular a la mano, un codigo de MFA/recuperacion a medias,
   clave marcada como vencida, etc.) - asi queda en un estado 100%
   limpio y SI o SI podes entrar con admin123, sin que te tranque
   nada de eso.

   Corre esto en el Editor de consultas: UNA VEZ en tu base LOCAL,
   y UNA VEZ en la base de Azure (AutoStyleDB). No borra nada mas.
   ============================================================ */

IF EXISTS (SELECT 1 FROM Usuarios WHERE Correo = 'admin@autostyle.com')
BEGIN
    UPDATE Usuarios
    SET ClaveHash = '$2b$10$iAFm7jfDKdbi6Z7dgRfDquTEGAQBgsrCVSWyrgBXDdS5f9v2m8bri',
        Rol = 'Dueño',
        FechaCambioClave = SYSUTCDATETIME(),
        IntentosFallidos = 0,
        BloqueadoHasta = NULL,
        CodigoRecuperacion = NULL,
        CodigoRecuperacionExpira = NULL,
        MfaCodigo = NULL,
        MfaCodigoExpira = NULL,
        TotpSecret = NULL,
        TotpSecretPendiente = NULL,
        TotpHabilitado = 0,
        ModificadoPor = 'resetear_admin.sql'
    WHERE Correo = 'admin@autostyle.com';
END
ELSE
BEGIN
    INSERT INTO Usuarios (Correo, ClaveHash, Rol, ModificadoPor)
    VALUES ('admin@autostyle.com', '$2b$10$iAFm7jfDKdbi6Z7dgRfDquTEGAQBgsrCVSWyrgBXDdS5f9v2m8bri', 'Dueño', 'resetear_admin.sql');
END
GO
