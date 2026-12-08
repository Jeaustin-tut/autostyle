using AutoStyle.ApiSocios.Datos;
using AutoStyle.ApiSocios.Errores;
using AutoStyle.ApiSocios.Modelos;

namespace AutoStyle.ApiSocios.Seguridad;

/// <summary>
/// Puerta de entrada de /api/v1: identifica al socio por su llave.
///   401  sin llave, llave desconocida o llave desactivada
///        (siempre el mismo mensaje: no se le dice al que adivina cual fallo)
///   403  la llave existe, pero el socio esta Inactivo
/// Si todo va bien, deja al socio en HttpContext.Items para que los metodos
/// revisen sus permisos.
/// </summary>
public class AutenticacionSocios
{
    public const string ClaveItem = "socio";

    private readonly RequestDelegate _siguiente;
    private readonly ILogger<AutenticacionSocios> _log;

    public AutenticacionSocios(RequestDelegate siguiente, ILogger<AutenticacionSocios> log)
    {
        _siguiente = siguiente;
        _log = log;
    }

    public async Task InvokeAsync(HttpContext contexto, IDatosAutoStyle datos)
    {
        if (!contexto.Request.Path.StartsWithSegments("/api"))
        {
            await _siguiente(contexto);
            return;
        }

        var llave = contexto.Request.Headers[LlaveSocio.Encabezado].ToString();
        if (string.IsNullOrWhiteSpace(llave) || llave.Length > LlaveSocio.LargoMaximo)
            throw new ErrorApi(401, "API key invalida o ausente.");

        var ct = contexto.RequestAborted;
        var socio = await datos.BuscarSocioPorLlaveAsync(LlaveSocio.Hash(llave.Trim()), ct);
        if (socio is null || !socio.LlaveActiva)
            throw new ErrorApi(401, "API key invalida o ausente.");
        if (!socio.Activo)
            throw new ErrorApi(403, "El socio comercial esta inactivo, no puede usar la API.");

        contexto.Items[ClaveItem] = socio;
        await datos.RegistrarUsoAsync(socio.LlaveId, ct);

        await _siguiente(contexto);

        // Bitacora de uso: que socio pidio que y que se le respondio.
        _log.LogInformation("socio={Socio} ({Tipo}) {Metodo} {Ruta} -> {Status}",
            socio.Nombre, socio.Tipo, contexto.Request.Method, contexto.Request.Path, contexto.Response.StatusCode);
    }
}

public static class PermisosSocio
{
    public const string ListarServicios = "servicios.listar";
    public const string ConsultarPedido = "pedidos.consultar";
    public const string SolicitarCotizacion = "cotizaciones.solicitar";
    public const string ConsultarHistorial = "historial.consultar";

    public static SocioApi SocioActual(this HttpContext contexto) =>
        (SocioApi)contexto.Items[AutenticacionSocios.ClaveItem]!;

    /// <summary>Solo deja pasar a los socios que tienen este permiso (403 a los demas).</summary>
    public static RouteHandlerBuilder RequierePermiso(this RouteHandlerBuilder ruta, string metodo) =>
        ruta.AddEndpointFilter(async (contexto, siguiente) =>
        {
            var socio = contexto.HttpContext.SocioActual();
            if (!socio.Permisos.Contains(metodo))
                throw new ErrorApi(403, $"Tu socio ({socio.Tipo}) no tiene permiso para usar este metodo ({metodo}).");
            return await siguiente(contexto);
        });
}
