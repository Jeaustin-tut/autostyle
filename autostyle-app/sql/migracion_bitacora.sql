/* ============================================================
   Migracion: Bitacora de auditoria a nivel de base de datos (H7)
   ---------------------------------------------------------------
   - Tabla Bitacora: una fila por cada operacion que los TRIGGERS de
     sql/migracion_bitacora_triggers.sql detectan (ese script va
     aparte porque CREATE TRIGGER tiene que ser la UNICA instruccion
     dentro de su propio "batch" de SQL Server, separado por GO).

   - Columna ModificadoPor (texto libre: el correo de quien hizo el
     cambio) en Servicios, Citas, Facturas, Pedidos, Clientes,
     Vehiculos y Usuarios. SQL Server no tiene forma de saber "quien"
     hizo un cambio por si solo (eso vive en el token JWT, a nivel de
     aplicacion) - por eso el backend tiene que decirlo explicitamente
     en cada INSERT/UPDATE (ver los *Repository.js correspondientes),
     y el trigger de cada tabla simplemente copia esa columna a la
     Bitacora. Antes de un DELETE, el backend primero ACTUALIZA
     ModificadoPor y LUEGO borra la fila, para que el trigger de
     DELETE (que solo puede leer la fila ya borrada, via la tabla
     especial "deleted") tambien sepa quien fue.

   - Columna FechaUltimoAcceso en Usuarios y Clientes: se actualiza en
     CADA login exitoso (sin importar si fue con el codigo por correo
     de HU4 o con Google Authenticator de HU5), para que el trigger de
     seguridad de esas dos tablas tenga una señal confiable de "este
     login se completo" sin tener que adivinar a partir de otras
     columnas.

   Corre esto UNA VEZ contra tu base local, y la MISMA UNA VEZ contra
   la base en Azure (Editor de consultas de AutoStyleDB). No borra
   nada de lo que ya existe, solo agrega la tabla y las columnas.
   Despues corre migracion_bitacora_triggers.sql.
   ============================================================ */

CREATE TABLE Bitacora (
  BitacoraID INT IDENTITY(1,1) PRIMARY KEY,
  Fecha DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  Tabla NVARCHAR(50) NOT NULL,       -- 'Servicios', 'Citas', 'Facturas', 'Pedidos', 'Clientes', 'Vehiculos', 'Usuarios'
  Accion NVARCHAR(40) NOT NULL,      -- 'INSERT' / 'UPDATE' / 'DELETE' de negocio, o un evento de seguridad puntual (ver triggers)
  RegistroID NVARCHAR(50) NULL,      -- el ID de la fila afectada, como texto (sirve para cualquier tabla)
  ModificadoPor NVARCHAR(150) NULL,  -- quien lo hizo (correo/email); NULL solo si de verdad no se pudo determinar
  Detalle NVARCHAR(400) NULL         -- texto libre con un poco mas de contexto
);
GO

ALTER TABLE Servicios ADD ModificadoPor NVARCHAR(150) NULL;
GO
ALTER TABLE Citas ADD ModificadoPor NVARCHAR(150) NULL;
GO
ALTER TABLE Facturas ADD ModificadoPor NVARCHAR(150) NULL;
GO
ALTER TABLE Pedidos ADD ModificadoPor NVARCHAR(150) NULL;
GO
ALTER TABLE Clientes ADD ModificadoPor NVARCHAR(150) NULL;
GO
ALTER TABLE Vehiculos ADD ModificadoPor NVARCHAR(150) NULL;
GO
ALTER TABLE Usuarios ADD ModificadoPor NVARCHAR(150) NULL;
GO

ALTER TABLE Usuarios ADD FechaUltimoAcceso DATETIME2 NULL;
GO
ALTER TABLE Clientes ADD FechaUltimoAcceso DATETIME2 NULL;
GO
