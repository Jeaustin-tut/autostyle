/* ============================================================
   Migracion: enlazar Citas con Pedidos

   Hasta ahora Pedidos, Citas y Cotizaciones eran independientes.
   Con esto, una cita puede saber de que pedido nacio (Citas.PedidoID),
   y el sistema crea/actualiza las citas solo cuando cambia el estado
   del pedido (ver pedidosService.cambiarEstado).

   Corre esto UNA VEZ contra tu base local (SSMS), ANTES de reiniciar
   el servidor Node con el codigo nuevo. Es seguro correrlo de nuevo:
   no duplica nada. No borra datos.
   ============================================================ */

IF COL_LENGTH('Citas', 'PedidoID') IS NULL
BEGIN
    ALTER TABLE Citas ADD PedidoID INT NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_Citas_Pedidos')
BEGIN
    -- NULL = cita creada a mano en el panel (sin pedido). Con valor = nacio de ese pedido.
    ALTER TABLE Citas ADD CONSTRAINT FK_Citas_Pedidos
        FOREIGN KEY (PedidoID) REFERENCES Pedidos(PedidoID);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Citas_PedidoID' AND object_id = OBJECT_ID('Citas'))
BEGIN
    CREATE INDEX IX_Citas_PedidoID ON Citas(PedidoID);
END
GO

SELECT 'Citas.PedidoID listo' AS Resultado,
       (SELECT COUNT(*) FROM Citas) AS TotalCitas,
       (SELECT COUNT(*) FROM Citas WHERE PedidoID IS NOT NULL) AS CitasConPedido;
GO
