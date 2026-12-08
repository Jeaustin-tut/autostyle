/* ============================================================
   Migracion: Google Authenticator / TOTP opcional por cuenta (HU5)
   - TotpSecret: la llave secreta (base32) ya CONFIRMADA, con la que
     se valida el codigo de 6 digitos en cada login. NULL si la
     cuenta nunca activo TOTP, o si lo desactivo despues.
   - TotpSecretPendiente: llave secreta generada al escanear el QR,
     pero TODAVIA NO confirmada (el usuario no ha metido el primer
     codigo correcto). Se mueve a TotpSecret solo cuando confirma;
     si nunca confirma, se queda aqui sin afectar el login normal.
     Columna separada a proposito, para no activar TOTP a medias.
   - TotpHabilitado: bit que dice si el login de esta cuenta debe
     pedir codigo de la app (1) o seguir con el codigo por correo
     de HU4 (0, el default - asi ninguna cuenta existente cambia de
     comportamiento hasta que la active a mano desde Seguridad).

   Corre esto UNA VEZ contra tu base local, y la MISMA UNA VEZ
   contra la base en Azure (Editor de consultas de AutoStyleDB).
   No borra nada de lo que ya existe, solo agrega columnas.
   ============================================================ */

ALTER TABLE Usuarios ADD TotpSecret NVARCHAR(200) NULL;
GO
ALTER TABLE Usuarios ADD TotpSecretPendiente NVARCHAR(200) NULL;
GO
ALTER TABLE Usuarios ADD TotpHabilitado BIT NOT NULL DEFAULT 0;
GO

ALTER TABLE Clientes ADD TotpSecret NVARCHAR(200) NULL;
GO
ALTER TABLE Clientes ADD TotpSecretPendiente NVARCHAR(200) NULL;
GO
ALTER TABLE Clientes ADD TotpHabilitado BIT NOT NULL DEFAULT 0;
GO
