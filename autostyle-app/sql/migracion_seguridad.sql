
ALTER TABLE Usuarios ADD FechaCambioClave DATETIME2 NOT NULL DEFAULT SYSDATETIME();
GO
ALTER TABLE Usuarios ADD IntentosFallidos INT NOT NULL DEFAULT 0;
GO
ALTER TABLE Usuarios ADD BloqueadoHasta DATETIME2 NULL;
GO
ALTER TABLE Usuarios ADD CodigoRecuperacion NVARCHAR(10) NULL;
GO
ALTER TABLE Usuarios ADD CodigoRecuperacionExpira DATETIME2 NULL;
GO

-- Historial de las claves anteriores de cada Usuario (para no dejar
-- repetir ninguna de las ultimas 10). Nunca se borra clave por clave,
-- solo se recorta a las ultimas 10 cuando se agrega una nueva.
CREATE TABLE UsuariosClaveHistorial (
    HistorialID     INT IDENTITY(1,1) PRIMARY KEY,
    UsuarioID       INT             NOT NULL,
    ClaveHash       NVARCHAR(200)   NOT NULL,
    FechaCreacion   DATETIME2       NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_UsuariosClaveHistorial_Usuarios FOREIGN KEY (UsuarioID)
        REFERENCES Usuarios(UsuarioID) ON DELETE CASCADE
);
GO

-- 2) Clientes: exactamente el mismo refuerzo, pero nullable en
--    FechaCambioClave porque un invitado (sin cuenta) no tiene clave.
ALTER TABLE Clientes ADD FechaCambioClave DATETIME2 NULL;
GO
ALTER TABLE Clientes ADD IntentosFallidos INT NOT NULL DEFAULT 0;
GO
ALTER TABLE Clientes ADD BloqueadoHasta DATETIME2 NULL;
GO
ALTER TABLE Clientes ADD CodigoRecuperacion NVARCHAR(10) NULL;
GO
ALTER TABLE Clientes ADD CodigoRecuperacionExpira DATETIME2 NULL;
GO

CREATE TABLE ClientesClaveHistorial (
    HistorialID     INT IDENTITY(1,1) PRIMARY KEY,
    ClienteID       INT             NOT NULL,
    ClaveHash       NVARCHAR(200)   NOT NULL,
    FechaCreacion   DATETIME2       NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_ClientesClaveHistorial_Clientes FOREIGN KEY (ClienteID)
        REFERENCES Clientes(ClienteID) ON DELETE CASCADE
);
GO
