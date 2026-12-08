/* ============================================================
   LIMPIEZA DE DATOS DE PRUEBA  (BORRA INFORMACION - NO SE PUEDE DESHACER)

   Deja VACIAS estas tablas, para empezar de cero y probar el flujo nuevo:
     Cotizaciones, SociosApiSolicitudes,
     Pedidos, PedidoItems, Pagos y PagosPayPal (si ya existen),
     Citas, CitaDetalle, Facturas
   y reinicia sus contadores de ID (el primer registro nuevo vuelve a ser 1).

   NO toca (se conservan):
     Servicios, Empleados, Usuarios del panel, SociosComerciales y sus
     llaves de API, ubicaciones/paises, catalogo de vehiculos y Bitacora
     (la bitacora es el registro de auditoria: no se debe borrar).
     Clientes y Vehiculos tampoco, a proposito: los Clientes incluyen las
     CUENTAS con clave de quienes se registraron en el sitio. Si de verdad
     quieres vaciarlos, mira el bloque OPCIONAL al final.

   ANTES DE CORRERLO (recomendado): haz un respaldo en SSMS ->
     clic derecho en AutoStyleDB > Tareas > Copia de seguridad.

   Corre este script SOLO contra tu base LOCAL. Todo va en una transaccion:
   si algo falla, no se borra nada.
   ============================================================ */

USE AutoStyleDB;
GO

SET XACT_ABORT ON;

-- Cuantos registros hay ahora (para que veas que se va a borrar):
SELECT 'ANTES' AS Momento,
       (SELECT COUNT(*) FROM Cotizaciones) AS Cotizaciones,
       (SELECT COUNT(*) FROM Pedidos)      AS Pedidos,
       (SELECT COUNT(*) FROM PedidoItems)  AS PedidoItems,
       (SELECT COUNT(*) FROM Citas)        AS Citas,
       (SELECT COUNT(*) FROM CitaDetalle)  AS CitaDetalle,
       (SELECT COUNT(*) FROM Facturas)     AS Facturas;

BEGIN TRANSACTION;
BEGIN TRY

    -- Los triggers de bitacora anotarian una fila "DELETE" por cada registro
    -- borrado aqui. Se apagan solo durante la limpieza y se vuelven a encender.
    IF OBJECT_ID('TR_Bitacora_Pedidos', 'TR') IS NOT NULL ALTER TABLE Pedidos  DISABLE TRIGGER TR_Bitacora_Pedidos;
    IF OBJECT_ID('TR_Bitacora_Citas', 'TR')   IS NOT NULL ALTER TABLE Citas    DISABLE TRIGGER TR_Bitacora_Citas;
    IF OBJECT_ID('TR_Bitacora_Facturas', 'TR') IS NOT NULL ALTER TABLE Facturas DISABLE TRIGGER TR_Bitacora_Facturas;

    -- Orden: primero las tablas "hijas", despues las "padres" (por las llaves foraneas).
    IF OBJECT_ID('SociosApiSolicitudes', 'U') IS NOT NULL DELETE FROM SociosApiSolicitudes;
    DELETE FROM Cotizaciones;

    DELETE FROM Facturas;
    DELETE FROM CitaDetalle;
    DELETE FROM Citas;

    -- Pagos (pasarela) cuelga de Pedidos: va antes. Si aun no corriste migracion_pagos.sql, se salta.
    IF OBJECT_ID('Pagos', 'U') IS NOT NULL DELETE FROM Pagos;
    -- Intentos de pago con PayPal (migracion_paypal.sql): tambien cuelgan de Pedidos.
    IF OBJECT_ID('PagosPayPal', 'U') IS NOT NULL DELETE FROM PagosPayPal;

    DELETE FROM PedidoItems;
    DELETE FROM Pedidos;

    -- Los contadores vuelven a empezar: el proximo ID sera 1.
    IF OBJECT_ID('SociosApiSolicitudes', 'U') IS NOT NULL DBCC CHECKIDENT ('SociosApiSolicitudes', RESEED, 0) WITH NO_INFOMSGS;
    DBCC CHECKIDENT ('Cotizaciones', RESEED, 0) WITH NO_INFOMSGS;
    DBCC CHECKIDENT ('Facturas',     RESEED, 0) WITH NO_INFOMSGS;
    DBCC CHECKIDENT ('CitaDetalle',  RESEED, 0) WITH NO_INFOMSGS;
    DBCC CHECKIDENT ('Citas',        RESEED, 0) WITH NO_INFOMSGS;
    DBCC CHECKIDENT ('PedidoItems',  RESEED, 0) WITH NO_INFOMSGS;
    DBCC CHECKIDENT ('Pedidos',      RESEED, 0) WITH NO_INFOMSGS;
    IF OBJECT_ID('Pagos', 'U') IS NOT NULL DBCC CHECKIDENT ('Pagos', RESEED, 0) WITH NO_INFOMSGS;
    IF OBJECT_ID('PagosPayPal', 'U') IS NOT NULL DBCC CHECKIDENT ('PagosPayPal', RESEED, 0) WITH NO_INFOMSGS;

    IF OBJECT_ID('TR_Bitacora_Pedidos', 'TR') IS NOT NULL ALTER TABLE Pedidos  ENABLE TRIGGER TR_Bitacora_Pedidos;
    IF OBJECT_ID('TR_Bitacora_Citas', 'TR')   IS NOT NULL ALTER TABLE Citas    ENABLE TRIGGER TR_Bitacora_Citas;
    IF OBJECT_ID('TR_Bitacora_Facturas', 'TR') IS NOT NULL ALTER TABLE Facturas ENABLE TRIGGER TR_Bitacora_Facturas;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;  -- muestra el error real; no se borro nada
END CATCH;
GO

SELECT 'DESPUES' AS Momento,
       (SELECT COUNT(*) FROM Cotizaciones) AS Cotizaciones,
       (SELECT COUNT(*) FROM Pedidos)      AS Pedidos,
       (SELECT COUNT(*) FROM PedidoItems)  AS PedidoItems,
       (SELECT COUNT(*) FROM Citas)        AS Citas,
       (SELECT COUNT(*) FROM CitaDetalle)  AS CitaDetalle,
       (SELECT COUNT(*) FROM Facturas)     AS Facturas;
GO

/* ------------------------------------------------------------
   OPCIONAL - vaciar tambien Clientes y Vehiculos (DESCOMENTAR A MANO)

   OJO: esto borra las cuentas de clientes registrados (con su clave) y todos
   los vehiculos. Los clientes tendran que volver a registrarse. Solo se puede
   hacer despues del bloque de arriba (ya no quedan pedidos ni citas que los usen).
   Si otra tabla que no revise referencia a Clientes/Vehiculos, SQL Server
   dara un error de llave foranea y no borrara nada.

   BEGIN TRANSACTION;
       DELETE FROM Vehiculos;
       DELETE FROM Clientes;
       DBCC CHECKIDENT ('Vehiculos', RESEED, 0) WITH NO_INFOMSGS;
       DBCC CHECKIDENT ('Clientes',  RESEED, 0) WITH NO_INFOMSGS;
   COMMIT TRANSACTION;
   ------------------------------------------------------------ */
