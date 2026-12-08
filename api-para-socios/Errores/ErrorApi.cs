using System.Data.Common;

namespace AutoStyle.ApiSocios.Errores;

/// <summary>
/// Un error "esperado" (datos malos, sin permiso, no existe...). Se lanza desde
/// cualquier parte y el manejador de abajo lo convierte en la respuesta JSON
/// { "mensaje": "...", "campos": { "campo": "detalle" } }, el mismo formato
/// de error que usan las otras APIs del proyecto.
/// </summary>
public class ErrorApi : Exception
{
    public int Status { get; }
    public Dictionary<string, string>? Campos { get; }

    public ErrorApi(int status, string mensaje, Dictionary<string, string>? campos = null) : base(mensaje)
    {
        Status = status;
        Campos = campos;
    }
}

public static class RespuestasError
{
    public static Task Escribir(HttpContext contexto, int status, string mensaje, Dictionary<string, string>? campos = null)
    {
        contexto.Response.StatusCode = status;
        contexto.Response.ContentType = "application/json; charset=utf-8";
        object cuerpo = campos is { Count: > 0 }
            ? new { mensaje, campos }
            : new { mensaje };
        return contexto.Response.WriteAsJsonAsync(cuerpo);
    }
}

/// <summary>Atrapa cualquier error de una peticion y lo convierte en JSON.</summary>
public class ManejadorErrores
{
    private readonly RequestDelegate _siguiente;
    private readonly ILogger<ManejadorErrores> _log;

    public ManejadorErrores(RequestDelegate siguiente, ILogger<ManejadorErrores> log)
    {
        _siguiente = siguiente;
        _log = log;
    }

    public async Task InvokeAsync(HttpContext contexto)
    {
        try
        {
            await _siguiente(contexto);
        }
        catch (ErrorApi e)
        {
            await RespuestasError.Escribir(contexto, e.Status, e.Message, e.Campos);
        }
        catch (DbException e)
        {
            // La base de datos no responde o rechazo la consulta.
            _log.LogError(e, "Error de base de datos");
            await RespuestasError.Escribir(contexto, 503, "No se pudo consultar la base de datos en este momento.");
        }
        catch (BadHttpRequestException e)
        {
            await RespuestasError.Escribir(contexto, 400, e.Message);
        }
        catch (Exception e)
        {
            _log.LogError(e, "Error no controlado");
            await RespuestasError.Escribir(contexto, 500, "Ocurrio un error en el servidor.");
        }
    }
}
