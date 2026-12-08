using System.Text.Json;
using System.Text.RegularExpressions;
using AutoStyle.ApiSocios.Errores;

namespace AutoStyle.ApiSocios.Validacion;

/// <summary>
/// Restricciones de datos: todo lo que manda el socio se valida aqui ANTES de
/// tocar la base de datos. Si algo no cumple, 400 con el detalle por campo.
/// </summary>
public static class Validador
{
    private static readonly Regex Codigo = new("^[A-Za-z0-9-]{4,20}$", RegexOptions.Compiled);
    private static readonly Regex Placa = new("^[A-Za-z0-9-]{3,10}$", RegexOptions.Compiled);
    private static readonly Regex Telefono = new("^[0-9]{8}$", RegexOptions.Compiled);

    public const int MaximoMensaje = 800;

    private static ErrorApi Invalido(string campo, string detalle) =>
        new(400, "Datos invalidos", new Dictionary<string, string> { [campo] = detalle });

    public static string CodigoSeguimiento(string? valor)
    {
        var v = (valor ?? "").Trim();
        if (!Codigo.IsMatch(v))
            throw Invalido("codigo", "El codigo de seguimiento debe tener de 4 a 20 letras, numeros o guiones.");
        return v.ToUpperInvariant();
    }

    public static string PlacaNormalizada(string? valor)
    {
        var v = (valor ?? "").Trim();
        if (!Placa.IsMatch(v))
            throw Invalido("placa", "La placa debe tener de 3 a 10 letras, numeros o guiones.");
        return v.ToUpperInvariant();
    }

    /// <summary>Cuerpo de POST /api/v1/cotizaciones. El servicio (si viene) se revisa contra la base en el endpoint.</summary>
    public readonly record struct DatosCotizacion(string NombreCliente, string TelefonoCliente, int? ServicioId, string? Mensaje);

    public static DatosCotizacion Cotizacion(JsonElement cuerpo)
    {
        if (cuerpo.ValueKind != JsonValueKind.Object)
            throw new ErrorApi(400, "El cuerpo debe ser un objeto JSON.");

        var campos = new Dictionary<string, string>();

        var nombre = LeerTexto(cuerpo, "nombreCliente", campos);
        if (campos.ContainsKey("nombreCliente")) { /* ya tiene su error */ }
        else if (nombre is null) campos["nombreCliente"] = "Este campo es obligatorio.";
        else
        {
            nombre = string.Join(' ', nombre.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
            if (nombre.Length < 3) campos["nombreCliente"] = "El nombre debe tener al menos 3 caracteres.";
            else if (nombre.Length > 150) campos["nombreCliente"] = "El nombre no puede pasar de 150 caracteres.";
        }

        var telefono = LeerTexto(cuerpo, "telefonoCliente", campos);
        if (campos.ContainsKey("telefonoCliente")) { }
        else if (telefono is null) campos["telefonoCliente"] = "Este campo es obligatorio.";
        else
        {
            telefono = Regex.Replace(telefono, @"[\s\-]", "");
            if (telefono.StartsWith("+506")) telefono = telefono[4..];
            else if (telefono.Length == 11 && telefono.StartsWith("506")) telefono = telefono[3..];
            if (!Telefono.IsMatch(telefono))
                campos["telefonoCliente"] = "El telefono debe tener 8 digitos (ej. 2234-5678).";
        }

        int? servicioId = null;
        if (cuerpo.TryGetProperty("servicioId", out var s) && s.ValueKind != JsonValueKind.Null)
        {
            if (s.ValueKind == JsonValueKind.Number && s.TryGetInt32(out var id) && id >= 1) servicioId = id;
            else campos["servicioId"] = "El servicioId debe ser un numero entero mayor a 0.";
        }

        var mensaje = LeerTexto(cuerpo, "mensaje", campos);
        if (!campos.ContainsKey("mensaje") && mensaje is not null)
        {
            mensaje = mensaje.Trim();
            if (mensaje.Length > MaximoMensaje)
                campos["mensaje"] = $"El mensaje no puede pasar de {MaximoMensaje} caracteres.";
            if (mensaje.Length == 0) mensaje = null;
        }

        if (campos.Count > 0) throw new ErrorApi(400, "Datos invalidos", campos);
        return new DatosCotizacion(nombre!, telefono!, servicioId, mensaje);
    }

    /// <summary>Lee un campo de texto opcional: null si no viene, error si viene pero no es texto.</summary>
    private static string? LeerTexto(JsonElement cuerpo, string nombre, Dictionary<string, string> campos)
    {
        if (!cuerpo.TryGetProperty(nombre, out var valor) || valor.ValueKind == JsonValueKind.Null) return null;
        if (valor.ValueKind != JsonValueKind.String)
        {
            campos[nombre] = "Debe ser texto.";
            return null;
        }
        var texto = valor.GetString()!.Trim();
        return texto.Length == 0 ? null : texto;
    }
}
