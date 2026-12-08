namespace AutoStyle.ApiSocios.Modelos;

// Los "modelos" son las formas de los datos que viajan por la API.
// Ninguno trae datos personales de clientes (telefono, direccion, correo):
// un socio comercial solo recibe lo que necesita para hacer su trabajo.

/// <summary>El socio que hizo la peticion, ya identificado por su llave.</summary>
public record SocioApi(
    int SocioId,
    int LlaveId,
    string Nombre,
    string Tipo,
    bool Activo,
    bool LlaveActiva,
    IReadOnlyCollection<string> Permisos);

public record ServicioDto(int ServicioId, string Nombre, string? Descripcion, decimal Precio, int DuracionMinutos);

public record ItemPedidoDto(string Marca, string Modelo, string Servicio, decimal Precio);

public record PedidoDto(
    string CodigoSeguimiento,
    string Estado,
    DateTime FechaCreacion,
    IReadOnlyList<ItemPedidoDto> Items,
    decimal Total);

public record VehiculoDto(string Marca, string Modelo, int? Anio);

public record ServicioRealizadoDto(DateTime Fecha, string Servicio, decimal Precio);

public record HistorialDto(VehiculoDto Vehiculo, int TotalServicios, IReadOnlyList<ServicioRealizadoDto> Servicios);

/// <summary>Solicitud de cotizacion ya validada, lista para guardarse.</summary>
public record NuevaCotizacion(
    int SocioId,
    string NombreSocio,
    string NombreCliente,
    string TelefonoCliente,
    int? ServicioId,
    string? Mensaje);

public record CotizacionCreadaDto(int CotizacionId, string Estado, DateTime FechaSolicitud, string Mensaje);
