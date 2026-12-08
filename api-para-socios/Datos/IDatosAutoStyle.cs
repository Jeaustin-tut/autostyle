using AutoStyle.ApiSocios.Modelos;

namespace AutoStyle.ApiSocios.Datos;

/// <summary>
/// Todo lo que esta API necesita de la base de datos. Hay dos formas de cumplirlo:
/// DatosSqlServer (la real, contra AutoStyleDB) y DatosMemoria (datos de ejemplo
/// en memoria, para probar la API sin base de datos).
/// </summary>
public interface IDatosAutoStyle
{
    Task<SocioApi?> BuscarSocioPorLlaveAsync(string llaveHash, CancellationToken ct);
    Task RegistrarUsoAsync(int llaveId, CancellationToken ct);

    Task<IReadOnlyList<ServicioDto>> ListarServiciosAsync(CancellationToken ct);
    Task<bool> ExisteServicioAsync(int servicioId, CancellationToken ct);

    Task<PedidoDto?> ObtenerPedidoAsync(string codigo, CancellationToken ct);
    Task<CotizacionCreadaDto> CrearCotizacionAsync(NuevaCotizacion cotizacion, CancellationToken ct);
    Task<HistorialDto?> ObtenerHistorialAsync(string placa, CancellationToken ct);
}
