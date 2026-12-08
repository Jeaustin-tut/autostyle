using System.Threading.RateLimiting;
using AutoStyle.ApiSocios.Datos;
using AutoStyle.ApiSocios.Endpoints;
using AutoStyle.ApiSocios.Errores;
using AutoStyle.ApiSocios.Seguridad;
using Microsoft.AspNetCore.RateLimiting;

// =====================================================================
// API PARA SOCIOS COMERCIALES - AutoStyle Detailing (C# / ASP.NET Core)
// ---------------------------------------------------------------------
// Tercera API del proyecto (las otras: Node = el sistema, Python = alta
// y administracion de socios). Esta es la que AutoStyle EXPONE: un socio
// comercial (aseguradora, concesionaria, etc.) la llama con su llave para
// pedirle 4 cosas a AutoStyle:
//   GET  /api/v1/servicios                    catalogo y precios
//   GET  /api/v1/pedidos/{codigo}             estado de un pedido
//   POST /api/v1/cotizaciones                 enviar una solicitud de cotizacion
//   GET  /api/v1/vehiculos/{placa}/historial  servicios hechos a un vehiculo
// Correr:  dotnet run      (queda en http://localhost:5100)
// =====================================================================

var builder = WebApplication.CreateBuilder(args);

// appsettings.Local.json (opcional, no se sube a git) trae la conexion a tu SQL Server.
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: false);

// ---------- de donde salen los datos ----------
var modo = (builder.Configuration["Datos:Modo"] ?? "sqlserver").ToLowerInvariant();
if (modo == "memoria")
{
    builder.Services.AddSingleton<IDatosAutoStyle, DatosMemoria>();
}
else
{
    var conexion = builder.Configuration.GetConnectionString("AutoStyle");
    if (string.IsNullOrWhiteSpace(conexion) || conexion.Contains("PON-AQUI"))
        throw new InvalidOperationException(
            "Falta la conexion a SQL Server. Copia appsettings.Local.example.json como appsettings.Local.json " +
            "y llena ConnectionStrings:AutoStyle (o usa Datos:Modo = memoria para probar sin base de datos).");
    builder.Services.AddSingleton<IDatosAutoStyle>(new DatosSqlServer(conexion));
}

// ---------- limite de peticiones ----------
// Dos topes a la vez: por llave (un socio no puede saturar la API) y por IP
// (frena a quien prueba llaves al azar). Al pasarse: 429 + Retry-After.
var porLlave = builder.Configuration.GetValue("Limites:PeticionesPorMinutoPorLlave", 30);
var porIp = builder.Configuration.GetValue("Limites:PeticionesPorMinutoPorIp", 120);

FixedWindowRateLimiterOptions Ventana(int permisos) => new()
{
    PermitLimit = permisos,
    Window = TimeSpan.FromMinutes(1),
    QueueLimit = 0,
};

builder.Services.AddRateLimiter(opciones =>
{
    opciones.GlobalLimiter = PartitionedRateLimiter.CreateChained(
        PartitionedRateLimiter.Create<HttpContext, string>(contexto =>
            RateLimitPartition.GetFixedWindowLimiter($"ip:{contexto.Connection.RemoteIpAddress}", _ => Ventana(porIp))),
        PartitionedRateLimiter.Create<HttpContext, string>(contexto =>
        {
            var llave = contexto.Request.Headers[LlaveSocio.Encabezado].ToString();
            return string.IsNullOrEmpty(llave)
                ? RateLimitPartition.GetNoLimiter("sin-llave")
                : RateLimitPartition.GetFixedWindowLimiter($"llave:{LlaveSocio.Hash(llave)}", _ => Ventana(porLlave));
        }));

    opciones.OnRejected = async (contexto, ct) =>
    {
        if (contexto.Lease.TryGetMetadata(MetadataName.RetryAfter, out var espera))
            contexto.HttpContext.Response.Headers.RetryAfter = ((int)espera.TotalSeconds).ToString();
        await RespuestasError.Escribir(contexto.HttpContext, 429,
            "Demasiadas peticiones. Espera un momento antes de volver a intentar.");
    };
});

var app = builder.Build();

// El orden importa: primero se atrapan errores, luego el limite, luego la llave, luego el metodo.
app.UseMiddleware<ManejadorErrores>();

// Respuestas sin cuerpo (404 de una ruta que no existe, 405...) tambien en JSON.
app.UseStatusCodePages(contexto =>
    RespuestasError.Escribir(contexto.HttpContext, contexto.HttpContext.Response.StatusCode,
        contexto.HttpContext.Response.StatusCode == 404 ? "Ruta no encontrada." : "Peticion no valida."));

app.UseRateLimiter();
app.UseMiddleware<AutenticacionSocios>();

// ---------- rutas publicas (no piden llave) ----------
app.MapGet("/", () => Results.Ok(new
{
    servicio = "AutoStyle - API para socios comerciales",
    version = "v1",
    autenticacion = $"Header {LlaveSocio.Encabezado} con la llave de tu socio",
    metodos = new[]
    {
        "GET  /api/v1/servicios",
        "GET  /api/v1/pedidos/{codigo}",
        "POST /api/v1/cotizaciones",
        "GET  /api/v1/vehiculos/{placa}/historial",
    },
}));

app.MapGet("/salud", async (IDatosAutoStyle datos, CancellationToken ct) =>
{
    // Solo dice si la API esta viva y si llega a los datos; no devuelve nada del negocio.
    string baseDatos;
    try
    {
        await datos.ExisteServicioAsync(1, ct);
        baseDatos = "ok";
    }
    catch
    {
        baseDatos = "error";
    }
    return Results.Ok(new { servicio = "api-para-socios", estado = "ok", baseDatos, modo });
});

// ---------- los 4 metodos para socios ----------
EndpointsSocios.Mapear(app);

app.Run();
