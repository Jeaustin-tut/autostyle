using System.Security.Cryptography;
using System.Text;

namespace AutoStyle.ApiSocios.Seguridad;

public static class LlaveSocio
{
    public const string Encabezado = "X-API-Key";
    public const int LargoMaximo = 200;

    /// <summary>
    /// Hash SHA-256 en hexadecimal (64 caracteres, minusculas). En la base de datos
    /// solo se guarda este hash, nunca la llave: asi, aunque alguien lea la tabla,
    /// no puede usar las llaves de los socios.
    /// </summary>
    public static string Hash(string llave) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(llave))).ToLowerInvariant();
}
