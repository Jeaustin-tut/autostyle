/* ============================================================
   Limpia clientes duplicados: mas de una fila en Clientes con el
   MISMO correo.

   Por que pasaba esto: el checkout de invitado creaba un Cliente
   nuevo cada vez, sin revisar si ya existia uno con ese correo (ya
   lo arregle en src/services/pedidosService.js). Si en algun momento
   pediste una cotizacion como invitado usando el MISMO correo de una
   cuenta que ya tenias registrada (o dos veces como invitado), te
   quedaron dos filas de Clientes con el mismo correo - una con clave
   (tu cuenta de verdad) y otra sin clave (la del invitado).

   Por que esto rompia el login: cuando el login busca "el cliente
   con este correo", SQL Server no garantiza cual de las dos filas
   repetidas te devuelve. A veces te da la fila SIN clave, y como esa
   fila no tiene clave que comparar, te dice "correo o clave
   incorrectos" aunque tu clave sea 100% correcta. Por eso "olvidé mi
   clave" si te deja entrar (ese flujo busca primero la fila que SI
   tiene clave) pero el login normal a veces no.

   Que hace este script: por cada correo repetido, se queda con UNA
   sola fila (la que tiene clave si alguna la tiene; si ninguna tiene
   clave, se queda con la mas antigua), le pasa los vehiculos y
   pedidos de las demas filas con ese correo a la que se queda, y
   borra las filas duplicadas. No toca ninguna fila de Clientes que
   no tenga el correo repetido.

   Corre esto UNA VEZ contra tu base LOCAL. Despues de correrlo,
   volve a correr sql/migracion_clientes_pedidos.sql (el CREATE UNIQUE
   INDEX de ahi fallaba mientras hubiera duplicados; ahora si debería
   poder crearse) para que la base ya no deje que esto vuelva a pasar.
   Repite los dos scripts en Azure cuando subas los cambios alla.
   ============================================================ */

DECLARE @Correo NVARCHAR(150);
DECLARE @IdBueno INT;

DECLARE correos CURSOR FOR
  SELECT Email FROM Clientes WHERE Email IS NOT NULL GROUP BY Email HAVING COUNT(*) > 1;

OPEN correos;
FETCH NEXT FROM correos INTO @Correo;

WHILE @@FETCH_STATUS = 0
BEGIN
  -- La fila "buena" que se queda: la que tiene clave (la cuenta de
  -- verdad), o si ninguna de las repetidas tiene clave, la mas
  -- antigua (el ClienteID mas chico).
  SELECT TOP 1 @IdBueno = ClienteID
  FROM Clientes
  WHERE Email = @Correo
  ORDER BY CASE WHEN ClaveHash IS NOT NULL THEN 0 ELSE 1 END, ClienteID ASC;

  UPDATE Vehiculos SET ClienteID = @IdBueno
  WHERE ClienteID IN (SELECT ClienteID FROM Clientes WHERE Email = @Correo AND ClienteID <> @IdBueno);

  UPDATE Pedidos SET ClienteID = @IdBueno
  WHERE ClienteID IN (SELECT ClienteID FROM Clientes WHERE Email = @Correo AND ClienteID <> @IdBueno);

  DELETE FROM Clientes WHERE Email = @Correo AND ClienteID <> @IdBueno;

  FETCH NEXT FROM correos INTO @Correo;
END

CLOSE correos;
DEALLOCATE correos;
GO

-- Verificacion: esto deberia devolver 0 filas. Si devuelve alguna,
-- avisame (no debería pasar, pero por si acaso).
SELECT Email, COUNT(*) AS Repetidos
FROM Clientes
WHERE Email IS NOT NULL
GROUP BY Email
HAVING COUNT(*) > 1;
GO
