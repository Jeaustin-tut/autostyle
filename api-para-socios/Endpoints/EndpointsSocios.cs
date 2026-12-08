using System.Text.Json;
using AutoStyle.ApiSocios.Datos;
using AutoStyle.ApiSocios.Errores;
using AutoStyle.ApiSocios.Modelos;
using AutoStyle.ApiSocios.Seguridad;
using AutoStyle.ApiSocios.Validacion;

namespace AutoStyle.ApiSocios.Endpoints;

/// <summary>
/// Los 4 metodos que AutoStyle expone a sus socios comerciales. Todos viven bajo
/// /api/v1, piden la llave del socio (X-API-Key) y, ademas, cada uno exige un
/// permiso distinto segun el tipo de socio (ver SociosApiPermisos).
/// </summary>
public static class EndpointsSocios
{
    public static void Mapear(WebApplication app)
    {
        var api = app.MapGroup("/api/v1");

        // 1) Catalogo de servicios y precios.
        api.MapGet("/servicios", async (IDatosAutoStyle datos, CancellationToken ct) =>
                Results.Ok(await datos.ListarServiciosAsync(ct)))
            .RequierePermiso(PermisosSocio.ListarServicios);

        // 2) Estado de un pedido por su codigo de seguimiento.
        api.MapGet("/pedidos/{codigo}", async (string codigo, IDatosAutoStyle datos, CancellationToken ct) =>
            {
                var limpio = Validador.CodigoSeguimiento(codigo);
                var pedido = await datos.ObtenerPedidoAsync(limpio, ct)
                             ?? throw new ErrorApi(404, "No existe un pedido con ese codigo de seguimiento.");
                return Results.Ok(pedido);
            })
            .RequierePermiso(PermisosSocio.ConsultarPedido);

        // 3) Enviar una solicitud de cotizacion a nombre de un cliente del socio.
        api.MapPost("/cotizaciones", async (HttpContext contexto, IDatosAutoStyle datos, CancellationToken ct) =>
            {
                JsonElement cuerpo;
                try
                {
                    cuerpo = await contexto.Request.ReadFromJsonAsync<JsonElement>(ct);
                }
                catch (JsonException)
                {
                    throw new ErrorApi(400, "El cuerpo no es un JSON valido.");
                }

                var d = Validador.Cotizacion(cuerpo);
                if (d.ServicioId is int servicioId && !await datos.ExisteServicioAsync(servicioId, ct))
                {
                    throw new ErrorApi(400, "Datos invalidos",
                        new Dictionary<string, string> { ["servicioId"] = "No existe un servicio activo con ese id." });
                }

                var socio = contexto.SocioActual();
                var creada = await datos.CrearCotizacionAsync(
                    new NuevaCotizacion(socio.SocioId, socio.Nombre, d.NombreCliente, d.TelefonoCliente, d.ServicioId, d.Mensaje), ct);
                return Results.Created($"/api/v1/cotizaciones/{creada.CotizacionId}", creada);
            })
            .RequierePermiso(PermisosSocio.SolicitarCotizacion);

        // 4) Historial de servicios realizados a un vehiculo, por placa.
        api.MapGet("/vehiculos/{placa}/historial", async (string placa, IDatosAutoStyle datos, CancellationToken ct) =>
            {
                var limpia = Validador.PlacaNormalizada(placa);
                var historial = await datos.ObtenerHistorialAsync(limpia, ct)
                                ?? throw new ErrorApi(404, "No hay un vehiculo registrado con esa placa.");
                return Results.Ok(historial);
            })
            .RequierePermiso(PermisosSocio.ConsultarHistorial);
    }
}
