/* ============================================================
   Migracion: API para socios comerciales (la que AutoStyle EXPONE)

   Esta es la tercera API del proyecto (hecha en C#, carpeta
   api-para-socios). Un socio comercial la llama con su propia
   llave para pedirle cosas a AutoStyle. Usa 3 tablas nuevas:

     SociosApiLlaves       la llave de cada socio. NUNCA se guarda la
                           llave en claro: solo su hash SHA-256 (si
                           alguien lee la tabla, no puede usar las llaves).
     SociosApiPermisos     que metodos puede usar cada socio
                           (ej. una aseguradora puede pedir el historial
                           de un vehiculo, un proveedor de productos no).
     SociosApiSolicitudes  que cotizaciones llegaron por medio de que socio.

   REQUISITO: antes corre sql/migracion_socios.sql (crea SociosComerciales).

   Corre esto UNA VEZ contra tu base local (SSMS). Es seguro correrlo
   de nuevo: no duplica nada.

   LLAVES DE DEMOSTRACION (solo para probar en Postman; en un uso real
   se generarian llaves nuevas y se guardaria solo su hash):
     Aseguradora          key-aseguradora-demo-2026
     Concesionaria        key-concesionaria-demo-2026
     Empresa de alquiler  key-alquiler-demo-2026
     Taller aliado        key-taller-demo-2026
     Proveedor productos  key-proveedor-demo-2026
   ============================================================ */

IF OBJECT_ID('SociosApiLlaves', 'U') IS NULL
BEGIN
    CREATE TABLE SociosApiLlaves (
        LlaveID        INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        SocioID        INT           NOT NULL,
        LlaveHash      CHAR(64)      NOT NULL,
        Activa         BIT           NOT NULL CONSTRAINT DF_SociosApiLlaves_Activa DEFAULT 1,
        FechaCreacion  DATETIME2     NOT NULL CONSTRAINT DF_SociosApiLlaves_Fecha DEFAULT SYSUTCDATETIME(),
        UltimoUso      DATETIME2     NULL,
        CONSTRAINT UQ_SociosApiLlaves_Hash UNIQUE (LlaveHash),
        CONSTRAINT FK_SociosApiLlaves_Socio FOREIGN KEY (SocioID) REFERENCES SociosComerciales(SocioID)
            ON DELETE CASCADE
    );
END
GO

IF OBJECT_ID('SociosApiPermisos', 'U') IS NULL
BEGIN
    CREATE TABLE SociosApiPermisos (
        SocioID  INT           NOT NULL,
        Metodo   NVARCHAR(40)  NOT NULL,
        CONSTRAINT PK_SociosApiPermisos PRIMARY KEY (SocioID, Metodo),
        CONSTRAINT FK_SociosApiPermisos_Socio FOREIGN KEY (SocioID) REFERENCES SociosComerciales(SocioID)
            ON DELETE CASCADE,
        CONSTRAINT CK_SociosApiPermisos_Metodo CHECK (Metodo IN (
            N'servicios.listar', N'pedidos.consultar', N'cotizaciones.solicitar', N'historial.consultar'
        ))
    );
END
GO

IF OBJECT_ID('SociosApiSolicitudes', 'U') IS NULL
BEGIN
    CREATE TABLE SociosApiSolicitudes (
        SolicitudID    INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        SocioID        INT        NOT NULL,
        CotizacionID   INT        NOT NULL,
        FechaCreacion  DATETIME2  NOT NULL CONSTRAINT DF_SociosApiSolicitudes_Fecha DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_SociosApiSolicitudes_Socio FOREIGN KEY (SocioID) REFERENCES SociosComerciales(SocioID),
        CONSTRAINT FK_SociosApiSolicitudes_Cotizacion FOREIGN KEY (CotizacionID) REFERENCES Cotizaciones(CotizacionID)
            ON DELETE CASCADE
    );
END
GO

/* ------------------------------------------------------------
   Permisos por tipo de socio (que metodos puede usar cada uno):
     servicios.listar        todos
     pedidos.consultar       aseguradora, concesionaria, empresa de alquiler
     cotizaciones.solicitar  todos menos el proveedor de productos
     historial.consultar     aseguradora, concesionaria, taller aliado
   Se dan a los socios que ya existen en SociosComerciales.
   ------------------------------------------------------------ */

;WITH Reglas (Tipo, Metodo) AS (
    SELECT N'Proveedor de productos', N'servicios.listar'
    UNION ALL SELECT N'Aseguradora', N'servicios.listar'
    UNION ALL SELECT N'Aseguradora', N'pedidos.consultar'
    UNION ALL SELECT N'Aseguradora', N'cotizaciones.solicitar'
    UNION ALL SELECT N'Aseguradora', N'historial.consultar'
    UNION ALL SELECT N'Concesionaria', N'servicios.listar'
    UNION ALL SELECT N'Concesionaria', N'pedidos.consultar'
    UNION ALL SELECT N'Concesionaria', N'cotizaciones.solicitar'
    UNION ALL SELECT N'Concesionaria', N'historial.consultar'
    UNION ALL SELECT N'Empresa de alquiler', N'servicios.listar'
    UNION ALL SELECT N'Empresa de alquiler', N'pedidos.consultar'
    UNION ALL SELECT N'Empresa de alquiler', N'cotizaciones.solicitar'
    UNION ALL SELECT N'Taller aliado', N'servicios.listar'
    UNION ALL SELECT N'Taller aliado', N'cotizaciones.solicitar'
    UNION ALL SELECT N'Taller aliado', N'historial.consultar'
)
INSERT INTO SociosApiPermisos (SocioID, Metodo)
SELECT s.SocioID, r.Metodo
FROM SociosComerciales s
JOIN Reglas r ON r.Tipo = s.Tipo
WHERE NOT EXISTS (
    SELECT 1 FROM SociosApiPermisos p WHERE p.SocioID = s.SocioID AND p.Metodo = r.Metodo
);
GO

/* ------------------------------------------------------------
   Llaves de demostracion para los 5 socios de ejemplo (solo el
   hash SHA-256; la llave en claro esta en el comentario de arriba).
   ------------------------------------------------------------ */

;WITH Demo (CedulaJuridica, LlaveHash) AS (
    SELECT '3101987654', 'a4e03b0cf3bbaf10234134fe848d7995cdfb136b1f427e9fa10a26d81fa1a25b'
    UNION ALL SELECT '3101234567', '380e7d89d4fb5c5e6bb3763556b57f2a2e4452931586874dad17e9f39e67d070'
    UNION ALL SELECT '3102345678', '7db29dd6c692d0af0ecacba2e040607153ee684583a898ac18c856ab2df96077'
    UNION ALL SELECT '3102765432', '9066ca49855edf3db87445c3bf5bd3192075c761f7dafb463d5881f058d1dcc2'
    UNION ALL SELECT '3101456789', '3051a6c152bd11ec2d0d04c5cd418c9068100e0c61898d9f456b4878e438d107'
)
INSERT INTO SociosApiLlaves (SocioID, LlaveHash)
SELECT s.SocioID, d.LlaveHash
FROM Demo d
JOIN SociosComerciales s ON s.CedulaJuridica = d.CedulaJuridica
WHERE NOT EXISTS (SELECT 1 FROM SociosApiLlaves l WHERE l.LlaveHash = d.LlaveHash);
GO

SELECT s.Nombre, s.Tipo, s.Estado,
       (SELECT COUNT(*) FROM SociosApiLlaves l WHERE l.SocioID = s.SocioID) AS Llaves,
       (SELECT COUNT(*) FROM SociosApiPermisos p WHERE p.SocioID = s.SocioID) AS Permisos
FROM SociosComerciales s
ORDER BY s.SocioID;
GO
