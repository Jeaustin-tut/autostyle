/* ============================================================
   Migracion: cifrado de datos sensibles de Clientes (H6)
   - Amplia Telefono y Direccion para que les quepa el texto
     cifrado (es mas largo que el original: "iv:authTag:cifrado",
     todo en base64).

   Corre esto UNA VEZ contra tu base local, y la MISMA UNA VEZ
   contra la base en Azure (Editor de consultas de AutoStyleDB).
   No borra nada de lo que ya existe, solo amplia dos columnas.

   IMPORTANTE: despues de correr ESTE script (y de poner
   ENCRYPTION_KEY en tu .env / en Azure, ver las instrucciones),
   corre tambien el script separado scripts/cifrar_clientes_existentes.js
   UNA SOLA VEZ para cifrar las filas de Clientes que ya existian
   antes de H6 (si no, esas filas se quedan en texto plano hasta
   que alguien las edite desde el panel - la app las sigue
   leyendo bien de todas formas, ver el "fallback" de
   src/services/cifrado.js, pero no quedan protegidas en la base
   hasta que se cifren).
   ============================================================ */

ALTER TABLE Clientes ALTER COLUMN Telefono NVARCHAR(200) NOT NULL;
GO
ALTER TABLE Clientes ALTER COLUMN Direccion NVARCHAR(500) NULL;
GO
