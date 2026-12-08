/* ============================================================

   ============================================================ */

IF OBJECT_ID('SociosComerciales', 'U') IS NULL
BEGIN
    CREATE TABLE SociosComerciales (
        SocioID            INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        Nombre             NVARCHAR(100)  NOT NULL,
        Tipo               NVARCHAR(40)   NOT NULL,
        CedulaJuridica     CHAR(10)       NOT NULL,
        Correo             NVARCHAR(150)  NOT NULL,
        Telefono           CHAR(8)        NOT NULL,
        Porcentaje         DECIMAL(5,2)   NOT NULL CONSTRAINT DF_Socios_Porcentaje DEFAULT 0,
        Estado             NVARCHAR(10)   NOT NULL CONSTRAINT DF_Socios_Estado DEFAULT 'Activo',
        FechaCreacion      DATETIME2      NOT NULL CONSTRAINT DF_Socios_FechaCreacion DEFAULT SYSUTCDATETIME(),
        FechaModificacion  DATETIME2      NULL,
        ModificadoPor      NVARCHAR(150)  NULL,

        CONSTRAINT UQ_Socios_Cedula UNIQUE (CedulaJuridica),
        CONSTRAINT UQ_Socios_Correo UNIQUE (Correo),
        CONSTRAINT CK_Socios_Nombre CHECK (LEN(LTRIM(RTRIM(Nombre))) >= 3),
        CONSTRAINT CK_Socios_Tipo CHECK (Tipo IN (
            N'Proveedor de productos',
            N'Aseguradora',
            N'Concesionaria',
            N'Empresa de alquiler',
            N'Taller aliado'
        )),
        CONSTRAINT CK_Socios_Cedula CHECK (
            CedulaJuridica LIKE '3[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'
        ),
        CONSTRAINT CK_Socios_Correo CHECK (Correo LIKE '%_@_%._%' AND Correo NOT LIKE '% %'),
        CONSTRAINT CK_Socios_Telefono CHECK (
            Telefono LIKE '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'
        ),
        CONSTRAINT CK_Socios_Porcentaje CHECK (Porcentaje >= 0 AND Porcentaje <= 100),
        CONSTRAINT CK_Socios_Estado CHECK (Estado IN (N'Activo', N'Inactivo'))
    );
END
GO

/* ------------------------------------------------------------
   Los 5 socios comerciales de AutoStyle Detailing (datos de
   ejemplo para el proyecto: nombres, cedulas y correos inventados).
   Porcentaje = descuento que nos da el socio (proveedores) o
   comision/descuento del convenio (los demas).
   ------------------------------------------------------------ */

IF NOT EXISTS (SELECT 1 FROM SociosComerciales WHERE CedulaJuridica = '3101456789')
    INSERT INTO SociosComerciales (Nombre, Tipo, CedulaJuridica, Correo, Telefono, Porcentaje, ModificadoPor)
    VALUES (N'Quimicos Automotrices del Valle S.A.', N'Proveedor de productos', '3101456789',
            N'ventas@quimicosdelvalle.example', '22345678', 12.00, N'migracion');

IF NOT EXISTS (SELECT 1 FROM SociosComerciales WHERE CedulaJuridica = '3101987654')
    INSERT INTO SociosComerciales (Nombre, Tipo, CedulaJuridica, Correo, Telefono, Porcentaje, ModificadoPor)
    VALUES (N'Seguros Pura Vida S.A.', N'Aseguradora', '3101987654',
            N'alianzas@segurospuravida.example', '22001122', 10.00, N'migracion');

IF NOT EXISTS (SELECT 1 FROM SociosComerciales WHERE CedulaJuridica = '3101234567')
    INSERT INTO SociosComerciales (Nombre, Tipo, CedulaJuridica, Correo, Telefono, Porcentaje, ModificadoPor)
    VALUES (N'Autos del Pacifico S.A.', N'Concesionaria', '3101234567',
            N'postventa@autosdelpacifico.example', '26345500', 8.50, N'migracion');

IF NOT EXISTS (SELECT 1 FROM SociosComerciales WHERE CedulaJuridica = '3102345678')
    INSERT INTO SociosComerciales (Nombre, Tipo, CedulaJuridica, Correo, Telefono, Porcentaje, ModificadoPor)
    VALUES (N'Rent a Car Tico Express S.R.L.', N'Empresa de alquiler', '3102345678',
            N'flotas@ticoexpress.example', '24400099', 15.00, N'migracion');

IF NOT EXISTS (SELECT 1 FROM SociosComerciales WHERE CedulaJuridica = '3102765432')
    INSERT INTO SociosComerciales (Nombre, Tipo, CedulaJuridica, Correo, Telefono, Porcentaje, ModificadoPor)
    VALUES (N'Taller Mecanico Los Hermanos S.R.L.', N'Taller aliado', '3102765432',
            N'contacto@tallerloshermanos.example', '88112233', 5.00, N'migracion');
GO

SELECT SocioID, Nombre, Tipo, CedulaJuridica, Estado FROM SociosComerciales ORDER BY SocioID;
GO
