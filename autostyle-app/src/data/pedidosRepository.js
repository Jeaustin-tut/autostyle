/**
 * CAPA DE DATOS - Repositorio de Pedidos y PedidoItems (H#22, H#23)
 * ---------------------------------------------------------------
 * Un Pedido es la "cotizacion carrito": un cliente (logueado o
 * invitado) junta uno o mas vehiculos, cada uno con uno o mas
 * servicios, y lo manda todo junto. PedidoItems guarda cada
 * combinacion vehiculo+servicio, con el precio "congelado" al
 * momento de pedirlo (igual idea que CitaDetalle).
 */

const { getPool, sql } = require('../config/db');
const cifrado = require('../services/cifrado');


const UBICACION_COLUMNAS = `
       pa.Nombre AS PaisNombre, pa.EtiquetaNivel1, pa.EtiquetaNivel2, pa.EtiquetaNivel3,
       u1.Nombre AS Nivel1Nombre, u2.Nombre AS Nivel2Nombre, u3.Nombre AS Nivel3Nombre`;
const UBICACION_JOINS = `
      LEFT JOIN Paises pa ON pa.PaisID = p.PaisID
      LEFT JOIN Ubicaciones u1 ON u1.UbicacionID = p.Nivel1ID
      LEFT JOIN Ubicaciones u2 ON u2.UbicacionID = p.Nivel2ID
      LEFT JOIN Ubicaciones u3 ON u3.UbicacionID = p.Nivel3ID`;

function descifrarFila(fila) {
  if (!fila) return fila;
  if ('TelefonoCliente' in fila) fila.TelefonoCliente = cifrado.desencriptar(fila.TelefonoCliente);
  if ('OtrasSenas' in fila) fila.OtrasSenas = cifrado.desencriptar(fila.OtrasSenas);
  return fila;
}


async function crear({ clienteId, codigoSeguimiento, notas, items, ubicacion, otrasSenas, modificadoPor }) {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();

  try {
    const resultadoPedido = await new sql.Request(transaction)
      .input('ClienteID', sql.Int, clienteId)
      .input('CodigoSeguimiento', sql.NVarChar(20), codigoSeguimiento)
      .input('Notas', sql.NVarChar(500), notas || null)
      .input('PaisID', sql.Int, ubicacion ? ubicacion.paisId : null)
      .input('Nivel1ID', sql.Int, ubicacion ? ubicacion.nivel1Id : null)
      .input('Nivel2ID', sql.Int, ubicacion ? ubicacion.nivel2Id : null)
      .input('Nivel3ID', sql.Int, ubicacion ? ubicacion.nivel3Id : null)
      .input('OtrasSenas', sql.NVarChar(500), cifrado.encriptar(otrasSenas || null))
      .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
      .query(`
        DECLARE @Insertado TABLE (PedidoID INT, CodigoSeguimiento NVARCHAR(20), Estado NVARCHAR(30), FechaCreacion DATETIME2);
        INSERT INTO Pedidos (ClienteID, CodigoSeguimiento, Notas, PaisID, Nivel1ID, Nivel2ID, Nivel3ID, OtrasSenas, ModificadoPor)
        OUTPUT INSERTED.PedidoID, INSERTED.CodigoSeguimiento, INSERTED.Estado, INSERTED.FechaCreacion
        INTO @Insertado
        VALUES (@ClienteID, @CodigoSeguimiento, @Notas, @PaisID, @Nivel1ID, @Nivel2ID, @Nivel3ID, @OtrasSenas, @ModificadoPor);
        SELECT * FROM @Insertado;
      `);
    const pedido = resultadoPedido.recordset[0];

    for (const item of items) {
      await new sql.Request(transaction)
        .input('PedidoID', sql.Int, pedido.PedidoID)
        .input('VehiculoID', sql.Int, item.vehiculoId)
        .input('ServicioID', sql.Int, item.servicioId)
        .input('PrecioAplicado', sql.Decimal(10, 2), item.precioAplicado)
        .query(`
          INSERT INTO PedidoItems (PedidoID, VehiculoID, ServicioID, PrecioAplicado)
          VALUES (@PedidoID, @VehiculoID, @ServicioID, @PrecioAplicado)
        `);
    }

    await transaction.commit();
    return pedido;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

// Los items de un pedido, con el nombre del vehiculo y del servicio
// ya resueltos (para no armar esa info aparte en la capa de negocio).
async function obtenerItems(pedidoId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('PedidoID', sql.Int, pedidoId)
    .query(`
      SELECT pi.PedidoItemID, pi.PedidoID, pi.PrecioAplicado,
             ve.VehiculoID, ve.Marca, ve.Modelo, ve.Placa,
             se.ServicioID, se.Nombre AS NombreServicio
      FROM PedidoItems pi
      JOIN Vehiculos ve ON ve.VehiculoID = pi.VehiculoID
      JOIN Servicios se ON se.ServicioID = pi.ServicioID
      WHERE pi.PedidoID = @PedidoID
      ORDER BY pi.PedidoItemID
    `);
  return resultado.recordset;
}

async function obtenerPorId(pedidoId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('PedidoID', sql.Int, pedidoId)
    .query(`
      SELECT p.PedidoID, p.ClienteID, p.CodigoSeguimiento, p.FechaCreacion, p.Estado, p.Notas,
             c.Nombre AS NombreCliente, c.Telefono AS TelefonoCliente,
             p.OtrasSenas,${UBICACION_COLUMNAS}
      FROM Pedidos p
      JOIN Clientes c ON c.ClienteID = p.ClienteID${UBICACION_JOINS}
      WHERE p.PedidoID = @PedidoID
    `);
  return descifrarFila(resultado.recordset[0]) || null;
}

// Esta es la consulta PUBLICA (cualquiera con el codigo de seguimiento la
// usa, incluso un invitado): por eso NO trae el telefono ni las otras
// señas (la direccion exacta), solo la zona (provincia/canton/distrito).
async function obtenerPorCodigo(codigo) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CodigoSeguimiento', sql.NVarChar(20), codigo)
    .query(`
      SELECT p.PedidoID, p.ClienteID, p.CodigoSeguimiento, p.FechaCreacion, p.Estado, p.Notas,
             c.Nombre AS NombreCliente,${UBICACION_COLUMNAS}
      FROM Pedidos p
      JOIN Clientes c ON c.ClienteID = p.ClienteID${UBICACION_JOINS}
      WHERE p.CodigoSeguimiento = @CodigoSeguimiento
    `);
  return descifrarFila(resultado.recordset[0]) || null;
}

async function obtenerPorCliente(clienteId) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('ClienteID', sql.Int, clienteId)
    .query(`
      SELECT p.PedidoID, p.ClienteID, p.CodigoSeguimiento, p.FechaCreacion, p.Estado, p.Notas,
             p.OtrasSenas,${UBICACION_COLUMNAS}
      FROM Pedidos p${UBICACION_JOINS}
      WHERE p.ClienteID = @ClienteID
      ORDER BY p.FechaCreacion DESC
    `);
  return resultado.recordset.map(descifrarFila);
}

// Para el panel admin: todos los pedidos, mas nuevos primero.
async function obtenerTodos() {
  const pool = await getPool();
  const resultado = await pool.request().query(`
    SELECT p.PedidoID, p.ClienteID, p.CodigoSeguimiento, p.FechaCreacion, p.Estado, p.Notas,
           c.Nombre AS NombreCliente, c.Telefono AS TelefonoCliente, c.EsInvitado,
           p.OtrasSenas,${UBICACION_COLUMNAS}
    FROM Pedidos p
    JOIN Clientes c ON c.ClienteID = p.ClienteID${UBICACION_JOINS}
    ORDER BY p.FechaCreacion DESC
  `);
  return resultado.recordset.map(descifrarFila);
}

async function actualizarEstado(pedidoId, estado, modificadoPor) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('PedidoID', sql.Int, pedidoId)
    .input('Estado', sql.NVarChar(30), estado)
    .input('ModificadoPor', sql.NVarChar(150), modificadoPor || null)
    .query(`
      DECLARE @Actualizado TABLE (PedidoID INT, Estado NVARCHAR(30));
      UPDATE Pedidos
      SET Estado = @Estado, ModificadoPor = @ModificadoPor
      OUTPUT INSERTED.PedidoID, INSERTED.Estado INTO @Actualizado
      WHERE PedidoID = @PedidoID;
      SELECT * FROM @Actualizado;
    `);
  return resultado.recordset[0] || null;
}

async function existeCodigo(codigo) {
  const pool = await getPool();
  const resultado = await pool
    .request()
    .input('CodigoSeguimiento', sql.NVarChar(20), codigo)
    .query('SELECT 1 FROM Pedidos WHERE CodigoSeguimiento = @CodigoSeguimiento');
  return resultado.recordset.length > 0;
}

module.exports = {
  crear,
  obtenerItems,
  obtenerPorId,
  obtenerPorCodigo,
  obtenerPorCliente,
  obtenerTodos,
  actualizarEstado,
  existeCodigo,
};
