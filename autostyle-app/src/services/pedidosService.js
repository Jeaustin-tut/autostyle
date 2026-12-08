/**
 * CAPA DE NEGOCIO - Pedidos (H#22, H#23)
 * ---------------------------------------------------------------
 * Esta es la "cotizacion carrito": el cliente (logueado o invitado)
 * arma una lista de vehiculos, cada uno con los servicios que
 * quiere, y la manda toda junta como UN pedido. Despues el dueño le
 * va cambiando el Estado desde el panel, y el cliente lo puede ver
 * (logueado automaticamente, o invitado con su codigo) como quien
 * seguiria un paquete.
 */

const pedidosRepository = require('../data/pedidosRepository');
const vehiculosRepository = require('../data/vehiculosRepository');
const vehiculosService = require('../services/vehiculosService');
const serviciosRepository = require('../data/serviciosRepository');
const clientesRepository = require('../data/clientesRepository');
const ubicacionesService = require('./ubicacionesService');
const citasRepository = require('../data/citasRepository');
const empleadosRepository = require('../data/empleadosRepository');
const ValidationError = require('./ValidationError');

const ESTADOS_VALIDOS = [
  'En revision',
  'Reserva confirmada',
  'Reserva realizada',
  'Servicio hecho',
  'Cancelada',
  'Pagada',
];

function validarInvitado(datos) {
  const campos = {};
  const nombre = (datos.nombre || '').trim();
  const telefono = (datos.telefono || '').trim();
  const email = (datos.email || '').trim();

  if (!nombre) campos.nombre = 'El nombre es obligatorio.';
  const telefonoSoloDigitos = telefono.replace(/\D/g, '');
  if (!telefono) {
    campos.telefono = 'El telefono es obligatorio.';
  } else if (telefonoSoloDigitos.length !== 8) {
    campos.telefono = 'El telefono debe tener 8 digitos.';
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    campos.email = 'El correo no tiene un formato valido.';
  }
  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  return { nombre, telefono, email };
}

function validarVehiculoNuevo(datos) {
  const campos = {};
  const marca = (datos.marca || '').trim();
  const modelo = (datos.modelo || '').trim();
  const anio = datos.anio ? Number(datos.anio) : null;
  const placa = (datos.placa || '').trim().toUpperCase();
  const color = (datos.color || '').trim();

  if (!marca) campos.marca = 'La marca es obligatoria.';
  if (!modelo) campos.modelo = 'El modelo es obligatorio.';
  if (!placa) campos.placa = 'La placa es obligatoria.';
  if (anio !== null && (!Number.isInteger(anio) || anio < 1950 || anio > 2100)) {
    campos.anio = 'El año no es valido.';
  }
  if (Object.keys(campos).length > 0) throw new ValidationError(campos);

  return { marca, modelo, anio, placa, color };
}

// Genera un codigo corto tipo "AS-4F2K" y revisa que no se repita
// (muy poco probable, pero mejor revisarlo que confiar en la suerte).
async function generarCodigoUnico() {
  const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I para que no se confundan al leerlo
  for (let intento = 0; intento < 8; intento += 1) {
    let sufijo = '';
    for (let i = 0; i < 5; i += 1) {
      sufijo += ALFABETO[Math.floor(Math.random() * ALFABETO.length)];
    }
    const codigo = `AS-${sufijo}`;
    // eslint-disable-next-line no-await-in-loop
    if (!(await pedidosRepository.existeCodigo(codigo))) return codigo;
  }
  throw new Error('No se pudo generar un codigo de seguimiento unico, intenta de nuevo.');
}

async function armarItems(grupos) {
  const items = [];
  for (const grupo of grupos) {
    const servicios = Array.isArray(grupo.servicios) ? grupo.servicios : [];
    if (servicios.length === 0) {
      throw new ValidationError({ vehiculos: 'Cada vehiculo debe tener al menos un servicio elegido.' });
    }
    for (const servicioId of servicios) {
      // eslint-disable-next-line no-await-in-loop
      const servicio = await serviciosRepository.obtenerPorId(Number(servicioId));
      if (!servicio) {
        throw new ValidationError({ servicios: 'Uno de los servicios elegidos ya no esta disponible.' });
      }
      items.push({ vehiculoId: grupo.vehiculoId, servicioId: servicio.ServicioID, precioAplicado: servicio.Precio });
    }
  }
  return items;
}

async function crear(datos, clienteAutenticado) {
  const grupos = Array.isArray(datos.vehiculos) ? datos.vehiculos : [];
  if (grupos.length === 0) {
    throw new ValidationError({ vehiculos: 'Agrega al menos un vehiculo con sus servicios al carrito.' });
  }

  let clienteId;
  let modificadoPor; // H7: el correo del cliente logueado, o la etiqueta del invitado (se calcula abajo)

  if (clienteAutenticado) {
    // Cliente logueado: cada grupo debe traer el id de UNO de sus
    // vehiculos ya guardados (nunca se crea un vehiculo nuevo aqui,
    // eso es cosa de "Mis vehiculos").
    clienteId = clienteAutenticado.ClienteID;
    modificadoPor = clienteAutenticado.Correo;

    for (const grupo of grupos) {
      const vehiculoId = Number(grupo.vehiculoId);
      if (!Number.isInteger(vehiculoId) || vehiculoId <= 0) {
        throw new ValidationError({ vehiculos: 'Selecciona uno de tus vehiculos guardados.' });
      }
      // eslint-disable-next-line no-await-in-loop
      const vehiculo = await vehiculosRepository.obtenerPorId(vehiculoId);
      if (!vehiculo || vehiculo.ClienteID !== clienteId) {
        throw new ValidationError({ vehiculos: 'Uno de los vehiculos elegidos no te pertenece.' });
      }
      grupo.vehiculoId = vehiculoId;
    }
  } else {
    // Invitado: se crea un Cliente liviano (sin clave, EsInvitado=1)
    // y cada grupo trae los datos del vehiculo directo en el carrito.
    // modificadoPor (H7): el correo del propio invitado si lo dio, o
    // una etiqueta con su nombre si no (el correo es opcional aqui).
    const invitado = validarInvitado(datos.invitado || {});
    modificadoPor = invitado.email || `Invitado: ${invitado.nombre}`;

    // Si ya existe un Cliente con este correo (una cuenta registrada
    // de verdad, o el invitado de un pedido anterior), reusamos esa
    // fila en vez de crear otra: dos filas de Clientes con el mismo
    // correo hacen que el login ya no sepa cual de las dos es la
    // cuenta de verdad (puede terminar leyendo la del invitado, que
    // no tiene clave, y decir "correo o clave incorrectos" aunque la
    // clave si sea correcta).
    const existente = invitado.email ? await clientesRepository.obtenerPorEmail(invitado.email) : null;
    const nuevoCliente = existente || (await clientesRepository.crear({
      nombre: invitado.nombre,
      telefono: invitado.telefono,
      email: invitado.email || null,
      esInvitado: true,
      modificadoPor,
    }));
    clienteId = nuevoCliente.ClienteID;

    for (const grupo of grupos) {
      const datosVehiculo = validarVehiculoNuevo(grupo.vehiculoNuevo || {});
      // eslint-disable-next-line no-await-in-loop
      const vehiculoCreado = await vehiculosService.crear({ clienteId, ...datosVehiculo }, modificadoPor);
      grupo.vehiculoId = vehiculoCreado.VehiculoID;
    }
  }

  // Ubicacion donde se atiende el vehiculo (pais -> nivel 1 -> nivel 2 ->
  // nivel 3 si lo hay), validada contra la base: el navegador solo manda
  // IDs, aqui se comprueba que formen una cadena real.
  const entradaUbicacion = datos.ubicacion || {};
  const ubicacion = await ubicacionesService.validarSeleccion(entradaUbicacion);
  const otrasSenas = (entradaUbicacion.otrasSenas || '').trim();
  if (otrasSenas.length > 250) {
    throw new ValidationError({ otrasSenas: 'Las otras señas no pueden pasar de 250 caracteres.' });
  }

  const items = await armarItems(grupos);
  const codigoSeguimiento = await generarCodigoUnico();
  const notas = (datos.notas || '').trim();

  const pedido = await pedidosRepository.crear({
    clienteId,
    codigoSeguimiento,
    notas,
    items,
    ubicacion,
    otrasSenas,
    modificadoPor,
  });
  const itemsGuardados = await pedidosRepository.obtenerItems(pedido.PedidoID);

  return { pedido, items: itemsGuardados };
}

async function listarMios(clienteId) {
  const pedidos = await pedidosRepository.obtenerPorCliente(clienteId);
  const conItems = [];
  for (const pedido of pedidos) {
    // eslint-disable-next-line no-await-in-loop
    const items = await pedidosRepository.obtenerItems(pedido.PedidoID);
    conItems.push({ ...pedido, items });
  }
  return conItems;
}

async function rastrearPorCodigo(codigo) {
  const pedido = await pedidosRepository.obtenerPorCodigo((codigo || '').trim().toUpperCase());
  if (!pedido) throw new ValidationError({ codigo: 'No encontramos ninguna cotizacion con ese codigo.' });
  const items = await pedidosRepository.obtenerItems(pedido.PedidoID);
  return { ...pedido, items };
}

async function listarTodosAdmin() {
  return pedidosRepository.obtenerTodos();
}

async function obtenerDetalleAdmin(pedidoId) {
  const pedido = await pedidosRepository.obtenerPorId(pedidoId);
  if (!pedido) throw new ValidationError({ pedidoId: 'Ese pedido no existe.' });
  const items = await pedidosRepository.obtenerItems(pedidoId);
  return { ...pedido, items };
}

// ---------------------------------------------------------------
// Pedido -> Citas (automatico)
// ---------------------------------------------------------------
// Cuando el estado del pedido cambia, sus citas se crean/actualizan solas
// (una cita por cada vehiculo del pedido, con sus servicios en CitaDetalle):
//   Reserva confirmada -> cita Programada
//   Reserva realizada  -> cita En proceso
//   Servicio hecho / Pagada -> cita Completada
//   Cancelada          -> cita Cancelada (las ya Completadas no se tocan)
//   En revision        -> no hace nada
// Asi el historial por placa que ve la API de socios siempre esta al dia.
const ESTADO_CITA_POR_ESTADO_PEDIDO = {
  'Reserva confirmada': 'Programada',
  'Reserva realizada': 'En proceso',
  'Servicio hecho': 'Completada',
  Pagada: 'Completada',
  Cancelada: 'Cancelada',
};

const HORA_INICIO_JORNADA = 8; // primera cita del dia
const HORA_FIN_JORNADA = 17; // ultima cita del dia
const MAX_INTENTOS_HORARIO = 60;

function saltarDomingo(fecha) {
  const f = new Date(fecha);
  while (f.getDay() === 0) {
    f.setDate(f.getDate() + 1);
    f.setHours(HORA_INICIO_JORNADA, 0, 0, 0);
  }
  return f;
}

// Citas por confirmar: manana a las 8:00 (sin domingos). Servicios ya hechos
// que se registran tarde: hoy, a la hora en punto actual.
function horarioInicial(estadoCita, ahora = new Date()) {
  const f = new Date(ahora);
  if (estadoCita === 'Completada') {
    f.setMinutes(0, 0, 0);
    return f;
  }
  f.setDate(f.getDate() + 1);
  f.setHours(HORA_INICIO_JORNADA, 0, 0, 0);
  return saltarDomingo(f);
}

function siguienteHorario(fecha) {
  const f = new Date(fecha);
  f.setHours(f.getHours() + 1);
  if (f.getHours() > HORA_FIN_JORNADA || f.getHours() < HORA_INICIO_JORNADA) {
    f.setDate(f.getDate() + 1);
    f.setHours(HORA_INICIO_JORNADA, 0, 0, 0);
  }
  return saltarDomingo(f);
}

// Un empleado no puede tener dos citas a la misma hora (indice UQ_Citas_EmpleadoHora):
// si la hora esta ocupada se prueba la siguiente, hasta encontrar una libre.
async function crearCitaEnHorarioLibre(datos, desde) {
  let fechaHora = desde;
  for (let intento = 0; intento < MAX_INTENTOS_HORARIO; intento += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await citasRepository.crear({ ...datos, fechaHora });
    } catch (error) {
      if (!String(error.message || '').includes('UQ_Citas_EmpleadoHora')) throw error;
      fechaHora = siguienteHorario(fechaHora);
    }
  }
  throw new ValidationError({ estado: 'No se encontro un horario libre para crear las citas de este pedido.' });
}

async function sincronizarCitas(pedido, estadoPedido, modificadoPor) {
  const estadoCita = ESTADO_CITA_POR_ESTADO_PEDIDO[estadoPedido];
  if (!estadoCita) return;

  const existentes = await citasRepository.obtenerPorPedido(pedido.PedidoID);

  // 1) Los vehiculos del pedido que todavia no tienen cita la reciben ahora
  //    (si ya tienen, no se duplica: cambiar de estado varias veces es seguro).
  if (estadoCita !== 'Cancelada') {
    const conCita = new Set(existentes.map((c) => c.VehiculoID));
    const itemsPorVehiculo = new Map();
    for (const item of await pedidosRepository.obtenerItems(pedido.PedidoID)) {
      if (conCita.has(item.VehiculoID)) continue;
      if (!itemsPorVehiculo.has(item.VehiculoID)) itemsPorVehiculo.set(item.VehiculoID, []);
      itemsPorVehiculo.get(item.VehiculoID).push(item);
    }

    if (itemsPorVehiculo.size > 0) {
      const empleados = await empleadosRepository.obtenerActivos();
      if (empleados.length === 0) {
        throw new ValidationError({
          estado: 'No hay empleados activos para asignar las citas de este pedido. Crea o activa uno en Empleados.',
        });
      }
      const empleadoId = empleados[0].EmpleadoID;

      for (const [vehiculoId, items] of itemsPorVehiculo) {
        // eslint-disable-next-line no-await-in-loop
        const cita = await crearCitaEnHorarioLibre({
          clienteId: pedido.ClienteID,
          vehiculoId,
          empleadoId,
          notas: `Generada desde el pedido ${pedido.CodigoSeguimiento}`,
          modificadoPor,
          pedidoId: pedido.PedidoID,
        }, horarioInicial(estadoCita));
        for (const item of items) {
          // eslint-disable-next-line no-await-in-loop
          await citasRepository.agregarDetalle(cita.CitaID, item.ServicioID, item.PrecioAplicado);
        }
        if (estadoCita !== 'Programada') {
          // eslint-disable-next-line no-await-in-loop
          await citasRepository.actualizarEstado(cita.CitaID, estadoCita, modificadoPor);
        }
      }
    }
  }

  // 2) Las citas que ya existian siguen al pedido.
  for (const cita of existentes) {
    if (cita.Estado === estadoCita) continue;
    if (estadoCita === 'Cancelada' && cita.Estado === 'Completada') continue;
    // eslint-disable-next-line no-await-in-loop
    await citasRepository.actualizarEstado(cita.CitaID, estadoCita, modificadoPor);
  }
}

async function cambiarEstado(pedidoId, estado, modificadoPor) {
  if (!ESTADOS_VALIDOS.includes(estado)) {
    throw new ValidationError({ estado: `El estado debe ser uno de: ${ESTADOS_VALIDOS.join(', ')}.` });
  }
  const existente = await pedidosRepository.obtenerPorId(pedidoId);
  if (!existente) throw new ValidationError({ pedidoId: 'Ese pedido no existe.' });
  // Primero las citas y despues el estado: si algo falla (ej. no hay empleados),
  // el pedido conserva su estado anterior y se puede reintentar sin duplicar nada.
  await sincronizarCitas(existente, estado, modificadoPor);
  return pedidosRepository.actualizarEstado(pedidoId, estado, modificadoPor);
}

module.exports = {
  ESTADOS_VALIDOS,
  crear,
  listarMios,
  rastrearPorCodigo,
  listarTodosAdmin,
  obtenerDetalleAdmin,
  cambiarEstado,
};
