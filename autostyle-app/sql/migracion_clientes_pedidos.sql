/* ============================================================
   Migracion: login de clientes + sistema de Pedidos
   (carrito de cotizacion multi-vehiculo con seguimiento)

   Corre esto UNA VEZ contra tu base local, y la MISMA UNA VEZ
   contra la base en Azure (Editor de consultas de AutoStyleDB).
   No borra nada de lo que ya existe, solo agrega columnas y
   tablas nuevas.
   ============================================================ */

-- 1) Los clientes ahora pueden tener una cuenta con contraseña.
--    ClaveHash queda NULL para clientes que solo pidieron una
--    cotizacion como invitados (nunca se registraron).
--    EsInvitado marca esos clientes para diferenciarlos.
ALTER TABLE Clientes ADD ClaveHash NVARCHAR(200) NULL;
GO

ALTER TABLE Clientes ADD EsInvitado BIT NOT NULL DEFAULT 1;
GO

-- Un correo no se puede repetir (para que el login sea unico),
-- pero varios clientes invitados sin correo (NULL) si pueden
-- coexistir: el indice filtrado solo revisa los que SI tienen correo.
CREATE UNIQUE INDEX UQ_Clientes_Email ON Clientes(Email) WHERE Email IS NOT NULL;
GO

-- 2) Pedidos: la "cotizacion carrito". Un pedido puede incluir
--    varios vehiculos, cada uno con sus propios servicios
--    (eso vive en PedidoItems). El Estado es el seguimiento
--    estilo "rastrear un paquete".
CREATE TABLE Pedidos (
    PedidoID          INT IDENTITY(1,1) PRIMARY KEY,
    ClienteID         INT             NOT NULL,
    CodigoSeguimiento NVARCHAR(20)    NOT NULL UNIQUE,
    FechaCreacion     DATETIME2       NOT NULL DEFAULT SYSDATETIME(),
    Estado            NVARCHAR(30)    NOT NULL DEFAULT 'En revision',
    Notas             NVARCHAR(500)   NULL,
    CONSTRAINT FK_Pedidos_Clientes FOREIGN KEY (ClienteID) REFERENCES Clientes(ClienteID),
    CONSTRAINT CK_Pedidos_Estado CHECK (Estado IN (
        'En revision', 'Reserva confirmada', 'Reserva realizada',
        'Servicio hecho', 'Cancelada', 'Pagada'
    ))
);
GO

-- 3) PedidoItems: una fila por cada combinacion vehiculo + servicio
--    dentro de un pedido (igual de idea que CitaDetalle, pero para
--    el carrito del cliente en vez de una cita que agenda el panel).
CREATE TABLE PedidoItems (
    PedidoItemID    INT IDENTITY(1,1) PRIMARY KEY,
    PedidoID        INT             NOT NULL,
    VehiculoID      INT             NOT NULL,
    ServicioID      INT             NOT NULL,
    PrecioAplicado  DECIMAL(10,2)   NOT NULL,
    CONSTRAINT FK_PedidoItems_Pedidos FOREIGN KEY (PedidoID)
        REFERENCES Pedidos(PedidoID) ON DELETE CASCADE,
    CONSTRAINT FK_PedidoItems_Vehiculos FOREIGN KEY (VehiculoID)
        REFERENCES Vehiculos(VehiculoID),
    CONSTRAINT FK_PedidoItems_Servicios FOREIGN KEY (ServicioID)
        REFERENCES Servicios(ServicioID)
);
GO
