

const { getPool, sql } = require('../src/config/db');
const cifrado = require('../src/services/cifrado');

function yaEstaCifrado(valor) {
  if (valor === null || valor === undefined || valor === '') return true; // nada que cifrar
  return String(valor).split(':').length === 3;
}

async function main() {
  const pool = await getPool();
  const { recordset: clientes } = await pool.request().query('SELECT ClienteID, Telefono, Direccion FROM Clientes');

  console.log(`Encontrados ${clientes.length} cliente(s).`);

  let actualizados = 0;
  for (const cliente of clientes) {
    const telefonoYaCifrado = yaEstaCifrado(cliente.Telefono);
    const direccionYaCifrada = yaEstaCifrado(cliente.Direccion);

    if (telefonoYaCifrado && direccionYaCifrada) continue;

    const nuevoTelefono = telefonoYaCifrado ? cliente.Telefono : cifrado.encriptar(cliente.Telefono);
    const nuevaDireccion = direccionYaCifrada ? cliente.Direccion : cifrado.encriptar(cliente.Direccion);

    await pool
      .request()
      .input('ClienteID', sql.Int, cliente.ClienteID)
      .input('Telefono', sql.NVarChar(200), nuevoTelefono)
      .input('Direccion', sql.NVarChar(500), nuevaDireccion)
      .query('UPDATE Clientes SET Telefono = @Telefono, Direccion = @Direccion WHERE ClienteID = @ClienteID');

    actualizados += 1;
  }

  console.log(`Listo: ${actualizados} cliente(s) cifrados ahora (los demas ya estaban cifrados, o no tenian nada que cifrar).`);
  process.exit(0);
}

main().catch((error) => {
  console.error('Error cifrando clientes existentes:', error);
  process.exit(1);
});
