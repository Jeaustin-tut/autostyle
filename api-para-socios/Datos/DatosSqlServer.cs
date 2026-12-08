using System.Data;
using System.Data.Common;
using AutoStyle.ApiSocios.Modelos;
using Microsoft.Data.SqlClient;

namespace AutoStyle.ApiSocios.Datos;

/// <summary>
/// La capa de datos real: consultas SQL contra AutoStyleDB, siempre con parametros
/// (@Algo), nunca pegando texto del socio dentro del SQL (asi no hay inyeccion SQL).
/// </summary>
public class DatosSqlServer : IDatosAutoStyle
{
    private readonly string _cadenaConexion;

    public DatosSqlServer(string cadenaConexion) => _cadenaConexion = cadenaConexion;

    // ---------- las consultas, todas juntas ----------
    private static class Sql
    {
        public const string SocioPorLlave = @"
            SELECT l.LlaveID, l.Activa, s.SocioID, s.Nombre, s.Tipo, s.Estado
            FROM SociosApiLlaves l
            JOIN SociosComerciales s ON s.SocioID = l.SocioID
            WHERE l.LlaveHash = @Hash";

        public const string PermisosDeSocio = @"
            SELECT Metodo FROM SociosApiPermisos WHERE SocioID = @SocioID";

        public const string RegistrarUso = @"
            UPDATE SociosApiLlaves SET UltimoUso = SYSUTCDATETIME() WHERE LlaveID = @LlaveID";

        public const string ServiciosActivos = @"
            SELECT ServicioID, Nombre, Descripcion, Precio, DuracionMinutos
            FROM Servicios
            WHERE Activo = 1
            ORDER BY Nombre";

        public const string ExisteServicio = @"
            SELECT COUNT(*) FROM Servicios WHERE ServicioID = @ServicioID AND Activo = 1";

        public const string PedidoPorCodigo = @"
            SELECT PedidoID, CodigoSeguimiento, FechaCreacion, Estado
            FROM Pedidos
            WHERE CodigoSeguimiento = @Codigo";

        public const string ItemsDePedido = @"
            SELECT ve.Marca, ve.Modelo, se.Nombre AS Servicio, pi.PrecioAplicado
            FROM PedidoItems pi
            JOIN Vehiculos ve ON ve.VehiculoID = pi.VehiculoID
            JOIN Servicios se ON se.ServicioID = pi.ServicioID
            WHERE pi.PedidoID = @PedidoID
            ORDER BY pi.PedidoItemID";

        public const string InsertarCotizacion = @"
            DECLARE @Insertado TABLE (CotizacionID INT, FechaSolicitud DATETIME2);
            INSERT INTO Cotizaciones (Nombre, Telefono, ServicioInteres, Mensaje, Estado)
            OUTPUT INSERTED.CotizacionID, INSERTED.FechaSolicitud INTO @Insertado
            VALUES (@Nombre, @Telefono, @ServicioInteres, @Mensaje, 'Pendiente');
            SELECT CotizacionID, FechaSolicitud FROM @Insertado";

        public const string RelacionarSolicitud = @"
            INSERT INTO SociosApiSolicitudes (SocioID, CotizacionID) VALUES (@SocioID, @CotizacionID)";

        public const string VehiculoPorPlaca = @"
            SELECT TOP 1 Marca, Modelo, Anio FROM Vehiculos WHERE Placa = @Placa";

        public const string ServiciosRealizados = @"
            SELECT TOP 50 ci.FechaHora, se.Nombre AS Servicio, cd.PrecioAplicado
            FROM Citas ci
            JOIN Vehiculos ve ON ve.VehiculoID = ci.VehiculoID
            JOIN CitaDetalle cd ON cd.CitaID = ci.CitaID
            JOIN Servicios se ON se.ServicioID = cd.ServicioID
            WHERE ve.Placa = @Placa AND ci.Estado = 'Completada'
            ORDER BY ci.FechaHora DESC";
    }

    // ---------- ayudantes ----------
    private async Task<DbConnection> AbrirAsync(CancellationToken ct)
    {
        DbConnection conexion = new SqlConnection(_cadenaConexion);
        await conexion.OpenAsync(ct);
        return conexion;
    }

    private static DbCommand Comando(DbConnection conexion, string sql, DbTransaction? transaccion = null)
    {
        var comando = conexion.CreateCommand();
        comando.CommandText = sql;
        comando.Transaction = transaccion;
        return comando;
    }

    private static void Param(DbCommand comando, string nombre, object? valor)
    {
        var p = comando.CreateParameter();
        p.ParameterName = nombre;
        p.Value = valor ?? DBNull.Value;
        comando.Parameters.Add(p);
    }

    // ---------- socios y llaves ----------
    public async Task<SocioApi?> BuscarSocioPorLlaveAsync(string llaveHash, CancellationToken ct)
    {
        await using var conexion = await AbrirAsync(ct);

        int llaveId, socioId;
        bool llaveActiva, activo;
        string nombre, tipo;

        await using (var cmd = Comando(conexion, Sql.SocioPorLlave))
        {
            Param(cmd, "@Hash", llaveHash);
            await using var lector = await cmd.ExecuteReaderAsync(ct);
            if (!await lector.ReadAsync(ct)) return null;
            llaveId = Convert.ToInt32(lector.GetValue(0));
            llaveActiva = lector.GetBoolean(1);
            socioId = Convert.ToInt32(lector.GetValue(2));
            nombre = lector.GetString(3);
            tipo = lector.GetString(4);
            activo = lector.GetString(5) == "Activo";
        }

        var permisos = new List<string>();
        await using (var cmd = Comando(conexion, Sql.PermisosDeSocio))
        {
            Param(cmd, "@SocioID", socioId);
            await using var lector = await cmd.ExecuteReaderAsync(ct);
            while (await lector.ReadAsync(ct)) permisos.Add(lector.GetString(0));
        }

        return new SocioApi(socioId, llaveId, nombre, tipo, activo, llaveActiva, permisos);
    }

    public async Task RegistrarUsoAsync(int llaveId, CancellationToken ct)
    {
        await using var conexion = await AbrirAsync(ct);
        await using var cmd = Comando(conexion, Sql.RegistrarUso);
        Param(cmd, "@LlaveID", llaveId);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    // ---------- servicios ----------
    public async Task<IReadOnlyList<ServicioDto>> ListarServiciosAsync(CancellationToken ct)
    {
        await using var conexion = await AbrirAsync(ct);
        await using var cmd = Comando(conexion, Sql.ServiciosActivos);
        await using var lector = await cmd.ExecuteReaderAsync(ct);

        var lista = new List<ServicioDto>();
        while (await lector.ReadAsync(ct))
        {
            lista.Add(new ServicioDto(
                Convert.ToInt32(lector.GetValue(0)),
                lector.GetString(1),
                lector.IsDBNull(2) ? null : lector.GetString(2),
                Convert.ToDecimal(lector.GetValue(3)),
                Convert.ToInt32(lector.GetValue(4))));
        }
        return lista;
    }

    public async Task<bool> ExisteServicioAsync(int servicioId, CancellationToken ct)
    {
        await using var conexion = await AbrirAsync(ct);
        await using var cmd = Comando(conexion, Sql.ExisteServicio);
        Param(cmd, "@ServicioID", servicioId);
        var cantidad = Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
        return cantidad > 0;
    }

    // ---------- pedidos ----------
    public async Task<PedidoDto?> ObtenerPedidoAsync(string codigo, CancellationToken ct)
    {
        await using var conexion = await AbrirAsync(ct);

        int pedidoId;
        string codigoSeguimiento, estado;
        DateTime fecha;

        await using (var cmd = Comando(conexion, Sql.PedidoPorCodigo))
        {
            Param(cmd, "@Codigo", codigo);
            await using var lector = await cmd.ExecuteReaderAsync(ct);
            if (!await lector.ReadAsync(ct)) return null;
            pedidoId = Convert.ToInt32(lector.GetValue(0));
            codigoSeguimiento = lector.GetString(1);
            fecha = lector.GetDateTime(2);
            estado = lector.GetString(3);
        }

        var items = new List<ItemPedidoDto>();
        await using (var cmd = Comando(conexion, Sql.ItemsDePedido))
        {
            Param(cmd, "@PedidoID", pedidoId);
            await using var lector = await cmd.ExecuteReaderAsync(ct);
            while (await lector.ReadAsync(ct))
                items.Add(new ItemPedidoDto(lector.GetString(0), lector.GetString(1), lector.GetString(2), Convert.ToDecimal(lector.GetValue(3))));
        }

        return new PedidoDto(codigoSeguimiento, estado, fecha, items, items.Sum(i => i.Precio));
    }

    // ---------- cotizaciones ----------
    public async Task<CotizacionCreadaDto> CrearCotizacionAsync(NuevaCotizacion c, CancellationToken ct)
    {
        await using var conexion = await AbrirAsync(ct);
        // Transaccion: se guarda la cotizacion Y su relacion con el socio, o no se guarda nada.
        await using var transaccion = await conexion.BeginTransactionAsync(ct);

        try
        {
            // Para que el dueño vea en su panel de donde llego, el mensaje lleva el nombre del socio.
            var prefijo = $"[Socio: {c.NombreSocio}] ";
            var mensaje = prefijo + (c.Mensaje ?? "Solicitud enviada por el socio comercial.");

            int cotizacionId;
            DateTime fecha;
            await using (var cmd = Comando(conexion, Sql.InsertarCotizacion, transaccion))
            {
                Param(cmd, "@Nombre", c.NombreCliente);
                Param(cmd, "@Telefono", c.TelefonoCliente);
                Param(cmd, "@ServicioInteres", c.ServicioId);
                Param(cmd, "@Mensaje", mensaje.Length > 1000 ? mensaje[..1000] : mensaje);
                await using var lector = await cmd.ExecuteReaderAsync(ct);
                await lector.ReadAsync(ct);
                cotizacionId = Convert.ToInt32(lector.GetValue(0));
                fecha = lector.GetDateTime(1);
            }

            await using (var cmd = Comando(conexion, Sql.RelacionarSolicitud, transaccion))
            {
                Param(cmd, "@SocioID", c.SocioId);
                Param(cmd, "@CotizacionID", cotizacionId);
                await cmd.ExecuteNonQueryAsync(ct);
            }

            await transaccion.CommitAsync(ct);
            return new CotizacionCreadaDto(cotizacionId, "Pendiente", fecha,
                "Solicitud recibida. El equipo de AutoStyle contactara al cliente.");
        }
        catch
        {
            await transaccion.RollbackAsync(ct);
            throw;
        }
    }

    // ---------- historial ----------
    public async Task<HistorialDto?> ObtenerHistorialAsync(string placa, CancellationToken ct)
    {
        await using var conexion = await AbrirAsync(ct);

        VehiculoDto vehiculo;
        await using (var cmd = Comando(conexion, Sql.VehiculoPorPlaca))
        {
            Param(cmd, "@Placa", placa);
            await using var lector = await cmd.ExecuteReaderAsync(ct);
            if (!await lector.ReadAsync(ct)) return null;
            vehiculo = new VehiculoDto(
                lector.GetString(0),
                lector.GetString(1),
                lector.IsDBNull(2) ? null : Convert.ToInt32(lector.GetValue(2)));
        }

        var servicios = new List<ServicioRealizadoDto>();
        await using (var cmd = Comando(conexion, Sql.ServiciosRealizados))
        {
            Param(cmd, "@Placa", placa);
            await using var lector = await cmd.ExecuteReaderAsync(ct);
            while (await lector.ReadAsync(ct))
                servicios.Add(new ServicioRealizadoDto(lector.GetDateTime(0), lector.GetString(1), Convert.ToDecimal(lector.GetValue(2))));
        }

        return new HistorialDto(vehiculo, servicios.Count, servicios);
    }
}
