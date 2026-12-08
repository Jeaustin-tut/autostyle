/* ============================================================
   Migracion: pasarela de pagos (tarjeta y SINPE Movil)

   Crea la tabla Pagos: una fila por cada INTENTO de pago de un pedido,
   aprobado o rechazado por el banco.

   Por seguridad AutoStyle NO guarda el numero de la tarjeta ni el CVV
   (eso lo procesa el banco). Solo guarda lo que un comprobante normal
   muestra: metodo, monto, resultado, la referencia que dio el banco y los
   ULTIMOS 4 digitos (de la tarjeta o del telefono del SINPE).

   REQUISITO: antes debe existir la tabla Pedidos
   (sql/migracion_clientes_pedidos.sql).

   Corre esto UNA VEZ contra tu base local (SSMS). Es seguro correrlo de
   nuevo: no duplica nada. No borra datos.
   ============================================================ */

IF OBJECT_ID('Pagos', 'U') IS NULL
BEGIN
    CREATE TABLE Pagos (
        PagoID          INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        PedidoID        INT             NOT NULL,
        Metodo          NVARCHAR(20)    NOT NULL,
        Monto           DECIMAL(10,2)   NOT NULL,
        Estado          NVARCHAR(15)    NOT NULL,
        Referencia      NVARCHAR(40)    NULL,   -- la da el banco (BNK-... o SNP-...)
        Marca           NVARCHAR(20)    NULL,   -- VISA / MASTERCARD / AMERICAN EXPRESS (solo tarjeta)
        UltimosDigitos  CHAR(4)         NULL,   -- ultimos 4 de la tarjeta o del telefono SINPE
        MensajeBanco    NVARCHAR(200)   NULL,   -- por que se rechazo, si fue rechazado
        FechaPago       DATETIME2       NOT NULL CONSTRAINT DF_Pagos_Fecha DEFAULT SYSDATETIME(),
        CONSTRAINT FK_Pagos_Pedidos FOREIGN KEY (PedidoID) REFERENCES Pedidos(PedidoID),
        CONSTRAINT CK_Pagos_Metodo  CHECK (Metodo IN (N'Tarjeta', N'SINPE Movil')),
        CONSTRAINT CK_Pagos_Estado  CHECK (Estado IN (N'Aprobado', N'Rechazado')),
        CONSTRAINT CK_Pagos_Monto   CHECK (Monto > 0)
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Pagos_PedidoID' AND object_id = OBJECT_ID('Pagos'))
BEGIN
    CREATE INDEX IX_Pagos_PedidoID ON Pagos(PedidoID);
END
GO

-- Un pedido solo puede tener UN pago aprobado (aunque el cliente pulse "Pagar"
-- dos veces seguidas). Los intentos rechazados si pueden ser varios.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Pagos_PedidoAprobado' AND object_id = OBJECT_ID('Pagos'))
BEGIN
    CREATE UNIQUE INDEX UQ_Pagos_PedidoAprobado ON Pagos(PedidoID) WHERE Estado = N'Aprobado';
END
GO

SELECT 'Tabla Pagos lista' AS Resultado, (SELECT COUNT(*) FROM Pagos) AS Pagos;
GO
