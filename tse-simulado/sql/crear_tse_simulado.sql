IF DB_ID(N'TSE_Simulado') IS NULL
    CREATE DATABASE TSE_Simulado;
GO

USE TSE_Simulado;
GO

/* ---------- Personas del padron ---------- */
-- Tipo 'Nacional'   -> Identificacion = cedula de 9 digitos (sin guiones).
-- Tipo 'Extranjero' -> Identificacion = DIMEX de 11 o 12 digitos.
IF OBJECT_ID(N'dbo.Personas', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Personas (
        PersonaID        INT IDENTITY(1,1) PRIMARY KEY,
        Tipo             VARCHAR(10)   NOT NULL
                         CONSTRAINT CK_Personas_Tipo CHECK (Tipo IN ('Nacional', 'Extranjero')),
        Identificacion   VARCHAR(12)   NOT NULL,
        Nombre           NVARCHAR(60)  NOT NULL,
        PrimerApellido   NVARCHAR(40)  NOT NULL,
        SegundoApellido  NVARCHAR(40)  NULL,          -- algunas personas no tienen segundo apellido
        FechaNacimiento  DATE          NOT NULL,
        Nacionalidad     NVARCHAR(40)  NOT NULL,
        CONSTRAINT UQ_Personas_Tipo_Identificacion UNIQUE (Tipo, Identificacion),
        CONSTRAINT CK_Personas_Identificacion CHECK (
            (Tipo = 'Nacional'   AND Identificacion NOT LIKE '%[^0-9]%' AND LEN(Identificacion) = 9)
         OR (Tipo = 'Extranjero' AND Identificacion NOT LIKE '%[^0-9]%' AND LEN(Identificacion) IN (11, 12))
        )
    );
END
GO

/* ---------- Registro de consultas (auditoria de la API) ---------- */
-- Por privacidad NO se guarda la identificacion completa: solo los
-- ultimos 3 digitos, enmascarados (ej. ******123).
IF OBJECT_ID(N'dbo.Consultas', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Consultas (
        ConsultaID            INT IDENTITY(1,1) PRIMARY KEY,
        FechaConsulta         DATETIME2     NOT NULL CONSTRAINT DF_Consultas_Fecha DEFAULT SYSDATETIME(),
        Tipo                  VARCHAR(10)   NOT NULL,
        IdentificacionMascara VARCHAR(12)   NOT NULL,
        Encontrada            BIT           NOT NULL
    );
END
GO

/* ---------- Datos ficticios ---------- */
-- Nacionales (cedula de 9 digitos: provincia + tomo + asiento).
MERGE dbo.Personas AS destino
USING (VALUES
    ('Nacional', '101110111', N'María Fernanda',  N'Rojas',     N'Vargas',   '1990-03-14', N'Costarricense'),
    ('Nacional', '202220222', N'José Andrés',     N'Mora',      N'Jiménez',  '1985-07-02', N'Costarricense'),
    ('Nacional', '303330333', N'Ana Lucía',       N'Quesada',   N'Araya',    '1998-11-23', N'Costarricense'),
    ('Nacional', '401440144', N'Carlos',          N'Solano',    N'Méndez',   '1979-01-30', N'Costarricense'),
    ('Nacional', '502550255', N'Daniela',         N'Chaves',    NULL,        '2001-05-09', N'Costarricense'),
    ('Nacional', '603660366', N'Luis Diego',      N'Barrantes', N'Salas',    '1993-09-17', N'Costarricense'),
    ('Nacional', '704770477', N'Sofía',           N'Alvarado',  N'Núñez',    '1988-12-05', N'Costarricense'),
    ('Nacional', '105880588', N'Esteban',         N'Castro',    N'Porras',   '1995-04-26', N'Costarricense'),
    ('Nacional', '206990699', N'Valeria',         N'Hernández', N'Campos',   '2000-08-19', N'Costarricense'),
    ('Nacional', '107770777', N'Jeaustin',        N'Solano',    N'Pérez',    '2002-02-11', N'Costarricense'),
    -- Extranjeros residentes (DIMEX de 12 digitos y uno de 11).
    ('Extranjero', '155800000101', N'Camila',    N'Ortega',    N'Rincón',   '1992-06-12', N'Colombiana'),
    ('Extranjero', '155800000202', N'Mateo',     N'Fernández', N'Lugo',     '1987-10-03', N'Argentina'),
    ('Extranjero', '155800000303', N'Valentina', N'Ruiz',      N'Cárdenas', '1996-01-21', N'Nicaragüense'),
    ('Extranjero', '155800000404', N'Andrés',    N'Pineda',    NULL,        '1990-09-08', N'Venezolana'),
    ('Extranjero', '155800000505', N'Isabella',  N'Romano',    N'Greco',    '1983-03-29', N'Italiana'),
    ('Extranjero', '15580000606',  N'Thomas',    N'Miller',    N'Brown',    '1978-12-15', N'Estadounidense'),
    ('Extranjero', '155800000707', N'Lucía',     N'Navarro',   N'Delgado',  '1999-07-07', N'Española')
) AS origen (Tipo, Identificacion, Nombre, PrimerApellido, SegundoApellido, FechaNacimiento, Nacionalidad)
ON destino.Tipo = origen.Tipo AND destino.Identificacion = origen.Identificacion
WHEN NOT MATCHED THEN
    INSERT (Tipo, Identificacion, Nombre, PrimerApellido, SegundoApellido, FechaNacimiento, Nacionalidad)
    VALUES (origen.Tipo, origen.Identificacion, origen.Nombre, origen.PrimerApellido,
            origen.SegundoApellido, origen.FechaNacimiento, origen.Nacionalidad);
GO

/* ---------- Verificacion rapida ---------- */
SELECT Tipo, COUNT(*) AS Personas FROM dbo.Personas GROUP BY Tipo;
GO
