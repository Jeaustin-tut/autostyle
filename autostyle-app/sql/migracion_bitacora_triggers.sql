/* ============================================================
   Migracion: TRIGGERS de auditoria (H7) - parte 2
   ---------------------------------------------------------------
   Corre esto DESPUES de migracion_bitacora.sql (ese script crea la
   tabla Bitacora y las columnas ModificadoPor/FechaUltimoAcceso que
   estos triggers necesitan). Cada CREATE TRIGGER tiene que ir solo
   en su propio "batch" de SQL Server, por eso hay un GO despues de
   cada uno - no se puede meter todo en un solo batch.

   Idea general de cada trigger:
     - AFTER INSERT  -> una fila nueva (Accion = 'INSERT')
     - AFTER DELETE  -> una fila borrada (Accion = 'DELETE'), usando
       SIEMPRE d.ModificadoPor (la app hizo un UPDATE ModificadoPor
       justo antes del DELETE, para que esto no quede en NULL)
     - AFTER UPDATE  -> en Servicios/Citas/Facturas/Pedidos/Vehiculos
       es siempre 'UPDATE' de negocio (lee ModificadoPor directo).
       En Clientes y Usuarios es mas fino: esas dos tablas tambien
       cargan datos de SEGURIDAD (clave, bloqueo, TOTP, etc), asi que
       el trigger usa la funcion UPDATE(columna) de SQL Server (true
       si esa columna vino en el SET del UPDATE, sin importar si el
       valor cambio de verdad) para adivinar CUAL funcion del
       repositorio disparo el cambio, y le pone un nombre de evento
       mas especifico que un simple "UPDATE". Los cambios que son
       puramente internos (ej. nada mas se guardo un codigo de MFA
       por correo, o un secreto de TOTP todavia pendiente de
       confirmar) a proposito NO generan fila en Bitacora: no son un
       evento de seguridad en si, nada mas un paso intermedio.
   ============================================================ */

-- ========================================================
-- Servicios, Citas, Facturas, Pedidos, Vehiculos:
-- triggers "simples" (solo negocio, sin logica de seguridad).
-- El AFTER DELETE de Servicios/Citas/Facturas/Pedidos no deberia
-- disparar nunca hoy (esas tablas nunca se borran de verdad, ver los
-- *Repository.js: "borrar" un servicio es desactivarlo, etc.), pero
-- se deja listo por si algun dia se agrega un DELETE de verdad ahi.
-- ========================================================

IF OBJECT_ID('TR_Bitacora_Servicios', 'TR') IS NOT NULL DROP TRIGGER TR_Bitacora_Servicios;
GO
CREATE TRIGGER TR_Bitacora_Servicios ON Servicios AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;
  IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Servicios', 'UPDATE', CAST(i.ServicioID AS NVARCHAR(50)), i.ModificadoPor, i.Nombre
    FROM inserted i;
  END
  ELSE IF EXISTS (SELECT 1 FROM inserted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Servicios', 'INSERT', CAST(i.ServicioID AS NVARCHAR(50)), i.ModificadoPor, i.Nombre
    FROM inserted i;
  END
  ELSE
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Servicios', 'DELETE', CAST(d.ServicioID AS NVARCHAR(50)), d.ModificadoPor, d.Nombre
    FROM deleted d;
  END
END
GO

IF OBJECT_ID('TR_Bitacora_Citas', 'TR') IS NOT NULL DROP TRIGGER TR_Bitacora_Citas;
GO
CREATE TRIGGER TR_Bitacora_Citas ON Citas AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;
  IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Citas', 'UPDATE', CAST(i.CitaID AS NVARCHAR(50)), i.ModificadoPor, i.Estado
    FROM inserted i;
  END
  ELSE IF EXISTS (SELECT 1 FROM inserted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Citas', 'INSERT', CAST(i.CitaID AS NVARCHAR(50)), i.ModificadoPor, i.Estado
    FROM inserted i;
  END
  ELSE
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Citas', 'DELETE', CAST(d.CitaID AS NVARCHAR(50)), d.ModificadoPor, d.Estado
    FROM deleted d;
  END
END
GO

IF OBJECT_ID('TR_Bitacora_Facturas', 'TR') IS NOT NULL DROP TRIGGER TR_Bitacora_Facturas;
GO
CREATE TRIGGER TR_Bitacora_Facturas ON Facturas AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;
  IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Facturas', 'UPDATE', CAST(i.FacturaID AS NVARCHAR(50)), i.ModificadoPor, i.EstadoPago
    FROM inserted i;
  END
  ELSE IF EXISTS (SELECT 1 FROM inserted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Facturas', 'INSERT', CAST(i.FacturaID AS NVARCHAR(50)), i.ModificadoPor, i.EstadoPago
    FROM inserted i;
  END
  ELSE
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Facturas', 'DELETE', CAST(d.FacturaID AS NVARCHAR(50)), d.ModificadoPor, d.EstadoPago
    FROM deleted d;
  END
END
GO

IF OBJECT_ID('TR_Bitacora_Pedidos', 'TR') IS NOT NULL DROP TRIGGER TR_Bitacora_Pedidos;
GO
CREATE TRIGGER TR_Bitacora_Pedidos ON Pedidos AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;
  IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Pedidos', 'UPDATE', CAST(i.PedidoID AS NVARCHAR(50)), i.ModificadoPor, i.CodigoSeguimiento
    FROM inserted i;
  END
  ELSE IF EXISTS (SELECT 1 FROM inserted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Pedidos', 'INSERT', CAST(i.PedidoID AS NVARCHAR(50)), i.ModificadoPor, i.CodigoSeguimiento
    FROM inserted i;
  END
  ELSE
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Pedidos', 'DELETE', CAST(d.PedidoID AS NVARCHAR(50)), d.ModificadoPor, d.CodigoSeguimiento
    FROM deleted d;
  END
END
GO

IF OBJECT_ID('TR_Bitacora_Vehiculos', 'TR') IS NOT NULL DROP TRIGGER TR_Bitacora_Vehiculos;
GO
CREATE TRIGGER TR_Bitacora_Vehiculos ON Vehiculos AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;
  IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Vehiculos', 'UPDATE', CAST(i.VehiculoID AS NVARCHAR(50)), i.ModificadoPor, i.Placa
    FROM inserted i;
  END
  ELSE IF EXISTS (SELECT 1 FROM inserted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Vehiculos', 'INSERT', CAST(i.VehiculoID AS NVARCHAR(50)), i.ModificadoPor, i.Placa
    FROM inserted i;
  END
  ELSE
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Vehiculos', 'DELETE', CAST(d.VehiculoID AS NVARCHAR(50)), d.ModificadoPor, d.Placa
    FROM deleted d;
  END
END
GO

-- ========================================================
-- Clientes: tabla "doble uso" (datos de negocio + seguridad propia
-- de la cuenta del cliente). El UPDATE se clasifica con UPDATE(col)
-- para distinguir "el admin le edito el nombre/telefono" de "el
-- cliente cambio su clave" de "este login tuvo exito", etc.
-- ========================================================

IF OBJECT_ID('TR_Bitacora_Clientes', 'TR') IS NOT NULL DROP TRIGGER TR_Bitacora_Clientes;
GO
CREATE TRIGGER TR_Bitacora_Clientes ON Clientes AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;

  IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
  BEGIN
    ;WITH Cambios AS (
      SELECT
        i.ClienteID,
        i.Nombre,
        i.Email,
        i.ModificadoPor,
        CASE
          WHEN UPDATE(ClaveHash) THEN 'CambioClave'
          WHEN UPDATE(TotpHabilitado) THEN
            CASE WHEN i.TotpHabilitado = 1 THEN 'TotpActivado' ELSE 'TotpDesactivado' END
          WHEN UPDATE(FechaUltimoAcceso) THEN 'LoginExitoso'
          WHEN UPDATE(BloqueadoHasta) AND i.BloqueadoHasta IS NOT NULL THEN 'CuentaBloqueada'
          WHEN UPDATE(IntentosFallidos) AND NOT UPDATE(BloqueadoHasta) THEN 'IntentoFallido'
          WHEN UPDATE(CodigoRecuperacion) AND i.CodigoRecuperacion IS NOT NULL THEN 'SolicitudRecuperacion'
          WHEN UPDATE(Nombre) THEN 'UPDATE'
          ELSE NULL
        END AS Accion
      FROM inserted i
    )
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT
      'Clientes',
      Accion,
      CAST(ClienteID AS NVARCHAR(50)),
      CASE WHEN Accion = 'UPDATE' THEN ModificadoPor ELSE Email END,
      Nombre
    FROM Cambios
    WHERE Accion IS NOT NULL;
  END
  ELSE IF EXISTS (SELECT 1 FROM inserted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Clientes', 'INSERT', CAST(i.ClienteID AS NVARCHAR(50)), i.ModificadoPor, i.Nombre
    FROM inserted i;
  END
  ELSE
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Clientes', 'DELETE', CAST(d.ClienteID AS NVARCHAR(50)), d.ModificadoPor, d.Nombre
    FROM deleted d;
  END
END
GO

-- ========================================================
-- Usuarios: cuentas del panel (Dueno/Empleado). A diferencia de
-- Clientes, hoy no existe un "actualizar negocio" para Usuarios (solo
-- crear/eliminar + todo lo de seguridad) - por eso todas las ramas de
-- UPDATE son eventos de seguridad de la PROPIA cuenta, y usan Correo
-- (self) como ModificadoPor en vez de la columna ModificadoPor.
-- ========================================================

IF OBJECT_ID('TR_Bitacora_Usuarios', 'TR') IS NOT NULL DROP TRIGGER TR_Bitacora_Usuarios;
GO
CREATE TRIGGER TR_Bitacora_Usuarios ON Usuarios AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;

  IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
  BEGIN
    ;WITH Cambios AS (
      SELECT
        i.UsuarioID,
        i.Correo,
        CASE
          WHEN UPDATE(ClaveHash) THEN 'CambioClave'
          WHEN UPDATE(TotpHabilitado) THEN
            CASE WHEN i.TotpHabilitado = 1 THEN 'TotpActivado' ELSE 'TotpDesactivado' END
          WHEN UPDATE(FechaUltimoAcceso) THEN 'LoginExitoso'
          WHEN UPDATE(BloqueadoHasta) AND i.BloqueadoHasta IS NOT NULL THEN 'CuentaBloqueada'
          WHEN UPDATE(IntentosFallidos) AND NOT UPDATE(BloqueadoHasta) THEN 'IntentoFallido'
          WHEN UPDATE(CodigoRecuperacion) AND i.CodigoRecuperacion IS NOT NULL THEN 'SolicitudRecuperacion'
          ELSE NULL
        END AS Accion
      FROM inserted i
    )
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Usuarios', Accion, CAST(UsuarioID AS NVARCHAR(50)), Correo, NULL
    FROM Cambios
    WHERE Accion IS NOT NULL;
  END
  ELSE IF EXISTS (SELECT 1 FROM inserted)
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Usuarios', 'INSERT', CAST(i.UsuarioID AS NVARCHAR(50)), i.ModificadoPor, i.Rol
    FROM inserted i;
  END
  ELSE
  BEGIN
    INSERT INTO Bitacora (Tabla, Accion, RegistroID, ModificadoPor, Detalle)
    SELECT 'Usuarios', 'DELETE', CAST(d.UsuarioID AS NVARCHAR(50)), d.ModificadoPor, d.Rol
    FROM deleted d;
  END
END
GO
