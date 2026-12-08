using AutoStyle.ApiSocios.Modelos;
using AutoStyle.ApiSocios.Seguridad;

namespace AutoStyle.ApiSocios.Datos;

/// <summary>
/// Datos de ejemplo en memoria (se pierden al apagar la API). Se activa con
/// Datos:Modo = "memoria" y sirve para probar la API sin SQL Server. Trae las
/// mismas llaves de demostracion que sql/migracion_socios_api.sql, mas un socio
/// inactivo para ver el 403.
/// </summary>
public class DatosMemoria : IDatosAutoStyle
{
    private static readonly string[] TodosLosMetodos =
        { PermisosSocio.ListarServicios, PermisosSocio.ConsultarPedido, PermisosSocio.SolicitarCotizacion, PermisosSocio.ConsultarHistorial };

    private readonly Dictionary<string, SocioApi> _sociosPorHash;
    private readonly object _candado = new();
    private int _siguienteCotizacion = 100;

    private readonly List<ServicioDto> _servicios = new()
    {
        new(1, "Lavado exterior", "Lavado a mano con shampoo neutro", 8000m, 45),
        new(2, "Detallado interior", "Aspirado profundo y limpieza de tapiceria", 25000m, 120),
        new(3, "Pulido y encerado", "Pulido de pintura y cera protectora", 45000m, 180),
        new(4, "Tratamiento ceramico", "Proteccion ceramica de larga duracion", 120000m, 360),
    };

    public DatosMemoria()
    {
        SocioApi Socio(int id, string nombre, string tipo, string llave, bool activo, params string[] permisos) =>
            new(id, id, nombre, tipo, activo, true, permisos);

        var socios = new[]
        {
            (Socio(2, "Seguros Pura Vida S.A.", "Aseguradora", "key-aseguradora-demo-2026", true,
                PermisosSocio.ListarServicios, PermisosSocio.ConsultarPedido, PermisosSocio.SolicitarCotizacion, PermisosSocio.ConsultarHistorial), "key-aseguradora-demo-2026"),
            (Socio(3, "Autos del Pacifico S.A.", "Concesionaria", "key-concesionaria-demo-2026", true,
                PermisosSocio.ListarServicios, PermisosSocio.ConsultarPedido, PermisosSocio.SolicitarCotizacion, PermisosSocio.ConsultarHistorial), "key-concesionaria-demo-2026"),
            (Socio(4, "Rent a Car Tico Express S.R.L.", "Empresa de alquiler", "key-alquiler-demo-2026", true,
                PermisosSocio.ListarServicios, PermisosSocio.ConsultarPedido, PermisosSocio.SolicitarCotizacion), "key-alquiler-demo-2026"),
            (Socio(5, "Taller Mecanico Los Hermanos S.R.L.", "Taller aliado", "key-taller-demo-2026", true,
                PermisosSocio.ListarServicios, PermisosSocio.SolicitarCotizacion, PermisosSocio.ConsultarHistorial), "key-taller-demo-2026"),
            (Socio(1, "Quimicos Automotrices del Valle S.A.", "Proveedor de productos", "key-proveedor-demo-2026", true,
                PermisosSocio.ListarServicios), "key-proveedor-demo-2026"),
            (Socio(6, "Socio Inactivo Demo S.A.", "Aseguradora", "key-inactivo-demo-2026", false, TodosLosMetodos), "key-inactivo-demo-2026"),
        };
        _sociosPorHash = socios.ToDictionary(x => LlaveSocio.Hash(x.Item2), x => x.Item1);
    }

    public Task<SocioApi?> BuscarSocioPorLlaveAsync(string llaveHash, CancellationToken ct) =>
        Task.FromResult(_sociosPorHash.TryGetValue(llaveHash, out var socio) ? socio : null);

    public Task RegistrarUsoAsync(int llaveId, CancellationToken ct) => Task.CompletedTask;

    public Task<IReadOnlyList<ServicioDto>> ListarServiciosAsync(CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<ServicioDto>>(_servicios);

    public Task<bool> ExisteServicioAsync(int servicioId, CancellationToken ct) =>
        Task.FromResult(_servicios.Any(s => s.ServicioId == servicioId));

    public Task<PedidoDto?> ObtenerPedidoAsync(string codigo, CancellationToken ct)
    {
        if (!string.Equals(codigo, "PED-DEMO01", StringComparison.OrdinalIgnoreCase)) return Task.FromResult<PedidoDto?>(null);
        var items = new List<ItemPedidoDto>
        {
            new("Toyota", "Corolla", "Lavado exterior", 8000m),
            new("Toyota", "Corolla", "Detallado interior", 25000m),
        };
        return Task.FromResult<PedidoDto?>(new PedidoDto("PED-DEMO01", "Reserva confirmada", new DateTime(2026, 11, 10, 9, 30, 0), items, items.Sum(i => i.Precio)));
    }

    public Task<CotizacionCreadaDto> CrearCotizacionAsync(NuevaCotizacion cotizacion, CancellationToken ct)
    {
        int id;
        lock (_candado) id = _siguienteCotizacion++;
        return Task.FromResult(new CotizacionCreadaDto(id, "Pendiente", DateTime.UtcNow,
            "Solicitud recibida. El equipo de AutoStyle contactara al cliente."));
    }

    public Task<HistorialDto?> ObtenerHistorialAsync(string placa, CancellationToken ct)
    {
        if (!string.Equals(placa, "ABC123", StringComparison.OrdinalIgnoreCase)) return Task.FromResult<HistorialDto?>(null);
        var servicios = new List<ServicioRealizadoDto>
        {
            new(new DateTime(2026, 10, 2, 14, 0, 0), "Pulido y encerado", 45000m),
            new(new DateTime(2026, 8, 15, 10, 0, 0), "Lavado exterior", 8000m),
        };
        return Task.FromResult<HistorialDto?>(new HistorialDto(new VehiculoDto("Toyota", "Corolla", 2020), servicios.Count, servicios));
    }
}
