/* ============================================================
   Migracion: pago con PayPal

   1) Crea la tabla PagosPayPal: una fila por cada vez que un cliente
      pulsa "Pagar con PayPal". Guarda el estado de ESE intento (Creada,
      Aprobada, Cancelada, Fallida) y los datos de la conversion a dolares,
      porque PayPal no acepta colones: se cobra el equivalente en USD con
      el tipo de cambio de venta del BCCR.
      - Referencia: codigo al azar e imposible de adivinar (32 caracteres). Es
        lo que viaja en la direccion de regreso desde PayPal.
      - OrderID / CaptureID: identificadores que da PayPal.
      AutoStyle NO guarda el correo ni datos personales del comprador de PayPal.

   2) Permite el metodo 'PayPal' en la tabla Pagos (el pago aprobado
      queda registrado alli, igual que tarjeta y SINPE Movil).

   REQUISITOS: tablas Pedidos (sql/migracion_clientes_pedidos.sql) y Pagos
   (sql/migracion_pagos.sql).

   Corre esto UNA VEZ contra tu base local (SSMS). Es seguro correrlo de
   nuevo: no duplica nada. No borra datos.
   ============================================================ */

IF OBJECT_ID('Pagos', 'U') IS NULL
BEGIN
    RAISERROR('Primero corre sql/migracion_pagos.sql (falta la tabla Pagos).', 16, 1);
    SET NOEXEC ON;
END
GO

IF OBJECT_ID('PagosPayPal', 'U') IS NULL
BEGIN
    CREATE TABLE PagosPayPal (
        PagoPayPalID      INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        Referencia        CHAR(32)        NOT NULL,
        PedidoID          INT             NOT NULL,
        OrderID           NVARCHAR(40)    NULL,   -- la orden que crea PayPal
        Estado            NVARCHAR(15)    NOT NULL CONSTRAINT DF_PagosPayPal_Estado DEFAULT N'Creada',
        MontoColones      DECIMAL(10,2)   NOT NULL,
        MontoUsd          DECIMAL(10,2)   NOT NULL,
        TipoCambio        DECIMAL(10,2)   NOT NULL,   -- colones por dolar (venta BCCR) usado en la conversion
        OrigenTipoCambio  NVARCHAR(12)    NULL,       -- bccr / guardado / referencia
        CaptureID         NVARCHAR(40)    NULL,       -- el cobro que confirma PayPal
        MensajeError      NVARCHAR(200)   NULL,
        FechaCreacion     DATETIME2       NOT NULL CONSTRAINT DF_PagosPayPal_Fecha DEFAULT SYSDATETIME(),
        FechaActualizacion DATETIME2      NULL,
        CONSTRAINT FK_PagosPayPal_Pedidos FOREIGN KEY (PedidoID) REFERENCES Pedidos(PedidoID),
        CONSTRAINT CK_PagosPayPal_Estado  CHECK (Estado IN (N'Creada', N'Aprobada', N'Cancelada', N'Fallida')),
        CONSTRAINT CK_PagosPayPal_Montos  CHECK (MontoColones > 0 AND MontoUsd > 0 AND TipoCambio > 0)
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_PagosPayPal_Referencia' AND object_id = OBJECT_ID('PagosPayPal'))
BEGIN
    CREATE UNIQUE INDEX UQ_PagosPayPal_Referencia ON PagosPayPal(Referencia);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_PagosPayPal_PedidoID' AND object_id = OBJECT_ID('PagosPayPal'))
BEGIN
    CREATE INDEX IX_PagosPayPal_PedidoID ON PagosPayPal(PedidoID);
END
GO

-- Una misma orden de PayPal no puede estar en dos filas.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_PagosPayPal_OrderID' AND object_id = OBJECT_ID('PagosPayPal'))
BEGIN
    CREATE UNIQUE INDEX UQ_PagosPayPal_OrderID ON PagosPayPal(OrderID) WHERE OrderID IS NOT NULL;
END
GO

-- Pagos: aceptar tambien el metodo 'PayPal'.
IF EXISTS (SELECT 1 FROM sys.check_constraints
           WHERE name = 'CK_Pagos_Metodo' AND parent_object_id = OBJECT_ID('Pagos') AND definition NOT LIKE N'%PayPal%')
BEGIN
    ALTER TABLE Pagos DROP CONSTRAINT CK_Pagos_Metodo;
    ALTER TABLE Pagos ADD CONSTRAINT CK_Pagos_Metodo CHECK (Metodo IN (N'Tarjeta', N'SINPE Movil', N'PayPal'));
END
GO

SET NOEXEC OFF;
GO

SELECT 'Tabla PagosPayPal lista' AS Resultado, (SELECT COUNT(*) FROM PagosPayPal) AS Intentos;
GO
