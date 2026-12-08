/**
 * CAPA DE INTERFAZ - Panel del dueño
 * ---------------------------------------------------------------
**/

const TOKEN_KEY = 'autostyle_admin_token';
const USUARIO_KEY = 'autostyle_admin_usuario';

// Mismo mecanismo que public/scripts.js: en la web es '' (rutas relativas
// /api/admin/...); en la app de Android empacada con Capacitor, config.js
// pone aqui la URL completa del backend en la nube. Viene de config.js,
// que el HTML debe cargar ANTES de este archivo.
const API_BASE_ROOT = window.AUTOSTYLE_BACKEND_URL || '';

// ---------- utilidades generales ----------

function escaparTexto(texto) {
  const div = document.createElement('div');
  div.textContent = texto == null ? '' : String(texto);
  return div.innerHTML;
}

function formatoMoneda(numero) {
  return Number(numero || 0).toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function aClaseEstado(estado) {
  return (estado || '').toLowerCase().replace(/\s+/g, '-');
}

function aFormatoInputFecha(fechaIso) {
  const fecha = new Date(fechaIso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${pad(fecha.getMonth() + 1)}-${pad(fecha.getDate())}T${pad(fecha.getHours())}:${pad(fecha.getMinutes())}`;
}

function formatoFechaLegible(fechaIso) {
  const fecha = new Date(fechaIso);
  return fecha.toLocaleString('es-CR', { dateStyle: 'medium', timeStyle: 'short' });
}

function mostrarToast(mensaje, tipo = 'exito') {
  const toast = document.getElementById('toast');
  toast.textContent = mensaje;
  toast.className = `toast toast--${tipo}`;
  clearTimeout(window.__toastTimeout);
  window.__toastTimeout = setTimeout(() => toast.classList.add('oculto'), 3200);
}

function limpiarErrores(form) {
  form.querySelectorAll('.campo-error').forEach((el) => { el.textContent = ''; });
}

function mostrarErroresCampos(form, campos) {
  limpiarErrores(form);
  if (!campos) return;
  Object.entries(campos).forEach(([clave, mensaje]) => {
    const el = form.querySelector(`[data-error-para="${clave}"]`);
    if (el) el.textContent = mensaje;
  });
}

function leerFormulario(form) {
  const datos = {};
  Array.from(form.elements).forEach((el) => {
    if (!el.name) return;
    datos[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  });
  return datos;
}

// ---------- HU1/H2/H3: requisitos de clave en vivo (checklist) ----------
// Mismas reglas que src/services/politicaClave.js en el backend, y el
// mismo componente que usa public/scripts.js (duplicado aqui a proposito:
// el panel y el sitio publico son dos frontends separados que no
// comparten JS, solo CSS, ver ../style.css y admin/style.css).
const REQUISITOS_CLAVE = [
  { id: 'longitud', etiqueta: 'Al menos 14 caracteres', prueba: (c) => c.length >= 14 },
  { id: 'mayuscula', etiqueta: 'Una letra mayúscula (A-Z)', prueba: (c) => /[A-Z]/.test(c) },
  { id: 'minuscula', etiqueta: 'Una letra minúscula (a-z)', prueba: (c) => /[a-z]/.test(c) },
  { id: 'numero', etiqueta: 'Un número (0-9)', prueba: (c) => /[0-9]/.test(c) },
  { id: 'simbolo', etiqueta: 'Un símbolo (ej: ! @ # $ %)', prueba: (c) => /[^A-Za-z0-9]/.test(c) },
];

function montarRequisitosClave(inputEl, listaEl, confirmarEl, coincideEl) {
  if (!inputEl || !listaEl) return () => true;

  listaEl.innerHTML = REQUISITOS_CLAVE.map((req) => (
    `<li class="requisitos-clave__item" data-requisito="${req.id}"><i class="fa-regular fa-circle"></i> ${req.etiqueta}</li>`
  )).join('');

  function evaluarRequisitos() {
    const clave = inputEl.value || '';
    REQUISITOS_CLAVE.forEach((req) => {
      const li = listaEl.querySelector(`[data-requisito="${req.id}"]`);
      if (!li) return;
      const ok = req.prueba(clave);
      li.classList.toggle('requisitos-clave__item--ok', ok);
      li.querySelector('i').className = ok ? 'fa-solid fa-circle-check' : 'fa-regular fa-circle';
    });
  }

  function evaluarCoincidencia() {
    if (!confirmarEl || !coincideEl) return;
    const confirmar = confirmarEl.value || '';
    if (!confirmar) {
      coincideEl.textContent = '';
      coincideEl.className = 'campo__coincide';
      return;
    }
    const ok = (inputEl.value || '') === confirmar;
    coincideEl.textContent = ok ? 'Las claves coinciden.' : 'Las claves no coinciden.';
    coincideEl.className = `campo__coincide ${ok ? 'campo__coincide--ok' : 'campo__coincide--mal'}`;
  }

  inputEl.addEventListener('input', () => { evaluarRequisitos(); evaluarCoincidencia(); });
  if (confirmarEl) confirmarEl.addEventListener('input', evaluarCoincidencia);

  return function cumpleTodo() {
    const clave = inputEl.value || '';
    const todoOk = REQUISITOS_CLAVE.every((req) => req.prueba(clave));
    return confirmarEl ? todoOk && clave === confirmarEl.value : todoOk;
  };
}

// ---------- sesion / peticiones protegidas ----------

function guardarSesion(token, usuario) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USUARIO_KEY, JSON.stringify(usuario));
}

function limpiarSesion() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USUARIO_KEY);
  localStorage.removeItem('autostyle_admin_biometria'); // H#4: sin sesion no tiene sentido ofrecer desbloqueo
}

// Pide algo a la API. Agrega el token si existe. Si el servidor dice 401,
// cierra la sesion y avisa (el llamador puede revisar error.sesionVencida).
async function peticion(ruta, opciones = {}) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, opciones.headers || {});
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.Authorization = `Bearer ${token}`;

  const respuesta = await fetch(API_BASE_ROOT + ruta, Object.assign({}, opciones, { headers }));

  if (respuesta.status === 401) {
    limpiarSesion();
    volverAlLogin();
    const error = new Error('Tu sesion vencio, inicia sesion de nuevo.');
    error.sesionVencida = true;
    throw error;
  }

  if (respuesta.status === 204) return null;

  const datos = await respuesta.json().catch(() => null);

  if (!respuesta.ok) {
    const error = new Error((datos && datos.mensaje) || 'Ocurrio un error.');
    error.campos = datos && datos.campos;
    throw error;
  }

  return datos;
}

// ---------- pantallas del panel ----------
// Ya no hay una pantalla de login AQUI: el login unico vive en la
// pagina publica (/, ver inicializarLoginPublico en ../scripts.js).
// Si este panel no tiene una sesion valida, lo unico que hace es
// mandar de vuelta a esa pagina.

function volverAlLogin() {
  // Ruta absoluta con archivo explicito (ver el comentario igual en
  // ../scripts.js): mas confiable que '../' dentro del WebView
  // empacado de la app de Android.
  window.location.href = '/index.html';
}

function mostrarPanel() {
  document.getElementById('appPanel').classList.remove('oculto');
  const usuario = JSON.parse(localStorage.getItem(USUARIO_KEY) || 'null');
  document.getElementById('adminCorreoUsuario').textContent = usuario ? usuario.Correo : '';
  aplicarPermisosPorRol();
  mostrarVista('servicios');
}

// H6: un Empleado solo puede ver/gestionar Servicios y Citas; todo lo
// demas (cotizaciones, pedidos, secciones, clientes, vehiculos,
// empleados, facturas, cuentas del panel) queda exclusivo del Rol
// "Dueño". El backend ya lo exige en cada ruta (ver soloDueno /
// soloLecturaParaEmpleado); esto solo oculta de la vista lo que de
// todas formas el servidor va a rechazar, para no mostrar botones
// que terminen en un error 403.
const VISTAS_SOLO_DUENO = ['cotizaciones', 'pedidos', 'secciones', 'clientes', 'vehiculos', 'empleados', 'facturas', 'bitacora', 'socios'];

function aplicarPermisosPorRol() {
  const usuario = JSON.parse(localStorage.getItem(USUARIO_KEY) || 'null');
  const esDueno = !usuario || usuario.Rol === 'Dueño'; // si no se sabe el rol, no se restringe (cuentas viejas sin Rol guardado)

  VISTAS_SOLO_DUENO.forEach((nombre) => {
    const boton = document.querySelector(`[data-vista="${nombre}"]`);
    if (boton) boton.classList.toggle('oculto', !esDueno);
  });

  // "Cuentas del panel" vive dentro de la vista Seguridad (que si ve
  // un Empleado, para cambiar su propia clave/MFA/biometria), pero el
  // bloque de cuentas en si es exclusivo del Dueño.
  const bloqueCuentas = document.getElementById('bloqueCuentasPanel');
  if (bloqueCuentas) bloqueCuentas.classList.toggle('oculto', !esDueno);
}

const CARGADORES_VISTA = {
  servicios: cargarServiciosAdmin,
  cotizaciones: cargarCotizacionesAdmin,
  pedidos: cargarPedidosAdmin,
  secciones: cargarSeccionesAdmin,
  clientes: cargarClientesAdmin,
  vehiculos: cargarVehiculosAdmin,
  empleados: cargarEmpleadosAdmin,
  citas: cargarCitasAdmin,
  facturas: cargarFacturasAdmin,
  bitacora: cargarBitacoraAdmin,
  socios: cargarSociosAdmin,
  seguridad: cargarSeguridadAdmin,
};

// No pide nada a la API al entrar: solo limpia el formulario de
// cambiar clave para que no se queden datos de una visita anterior.
async function cargarSeguridadAdmin() {
  const form = document.getElementById('formCambiarClaveAdmin');
  if (form) {
    form.reset();
    limpiarErrores(form);
    document.getElementById('adminClaveCoincide').textContent = '';
    document.getElementById('adminClaveCoincide').className = 'campo__coincide';
  }

  // H#4: desbloqueo con huella (disponible para cualquier cuenta).
  actualizarFilaBiometriaAdmin();

  // HU5: Google Authenticator (disponible para cualquier cuenta, dueño
  // o empleado).
  actualizarFilaTotpAdmin();

  // H6: cuentas del panel, exclusivo del Dueño (el backend ya rechaza
  // esto con 403 para un Empleado, asi que ni se pide).
  const esDueno = (obtenerUsuarioActual() || {}).Rol === 'Dueño';
  document.getElementById('btnNuevaCuentaUsuario').classList.toggle('oculto', !esDueno);
  if (esDueno) cargarUsuariosAdmin();
}

// El menu lateral solo se "abre/cierra" de verdad en celular (ver CSS);
// en escritorio siempre esta visible y estas clases no tienen efecto.
function abrirMenuMovil() {
  document.getElementById('adminNav').classList.add('admin-nav--abierto');
  document.getElementById('adminNavFondo').classList.add('admin-nav__fondo--visible');
}

function cerrarMenuMovil() {
  document.getElementById('adminNav').classList.remove('admin-nav--abierto');
  document.getElementById('adminNavFondo').classList.remove('admin-nav__fondo--visible');
}

function mostrarVista(nombre) {
  document.querySelectorAll('.vista').forEach((v) => v.classList.remove('vista--activa'));
  document.getElementById(`vista-${nombre}`).classList.add('vista--activa');
  document.querySelectorAll('.admin-nav__item').forEach((boton) => {
    boton.classList.toggle('admin-nav__item--activo', boton.dataset.vista === nombre);
  });
  cerrarMenuMovil();

  const cargar = CARGADORES_VISTA[nombre];
  if (cargar) {
    cargar().catch((error) => {
      if (!error.sesionVencida) mostrarToast(error.message, 'error');
    });
  }
}

function inicializarNavegacionPanel() {
  document.querySelectorAll('[data-vista]').forEach((boton) => {
    boton.addEventListener('click', () => mostrarVista(boton.dataset.vista));
  });
  document.getElementById('adminNavToggle').addEventListener('click', () => {
    const abierto = document.getElementById('adminNav').classList.contains('admin-nav--abierto');
    if (abierto) cerrarMenuMovil(); else abrirMenuMovil();
  });
  document.getElementById('adminNavFondo').addEventListener('click', cerrarMenuMovil);
  document.getElementById('btnSalir').addEventListener('click', () => {
    limpiarSesion();
    volverAlLogin();
  });
}
function inicializarDetalleFilaMovil() {
  document.querySelectorAll('.tabla-envoltura').forEach((envoltura) => {
    envoltura.addEventListener('click', (evento) => {
      // En escritorio ya se ven todas las columnas: no hace falta el popup.
      if (!window.matchMedia('(max-width: 820px)').matches) return;
      // Si tocaron un boton, un select, etc. dejalo hacer lo suyo
      // (editar, cambiar estado...) y no abras el popup encima.
      if (evento.target.closest('button, select, a, input, textarea')) return;
      const fila = evento.target.closest('tbody tr');
      if (!fila) return;
      mostrarDetalleFilaMovil(fila);
    });
  });

  document.getElementById('btnCerrarDetalleFila').addEventListener('click', cerrarDetalleFilaMovil);
  document.getElementById('modalDetalleFondo').addEventListener('click', cerrarDetalleFilaMovil);
}

function mostrarDetalleFilaMovil(fila) {
  const tabla = fila.closest('table');
  const celdas = Array.from(fila.children);
  if (!tabla || celdas.length <= 1) return; // fila de "no hay datos todavia"

  const encabezados = Array.from(tabla.querySelectorAll('thead th')).map((th) => th.textContent.trim());

  const items = encabezados.map((etiqueta, i) => {
    if (i === 0) return ''; // la primera columna ya se usa como titulo del popup
    const celda = celdas[i];
    // columnas sin encabezado (normalmente los botones de accion) ya se ven
    // aparte en la tabla, siempre visibles: no hace falta repetirlas aqui.
    if (!etiqueta || !celda) return '';
    const select = celda.querySelector('select');
    const valor = select
      ? escaparTexto(select.options[select.selectedIndex] ? select.options[select.selectedIndex].text : '')
      : celda.innerHTML.trim();
    if (!valor) return '';
    return `
      <div class="detalle-fila__item">
        <span class="detalle-fila__etiqueta">${escaparTexto(etiqueta)}</span>
        <span class="detalle-fila__valor">${valor}</span>
      </div>`;
  }).join('');

  // Si la primera celda trae una segunda linea (ej. Socios), el titulo es solo la parte principal.
  const celdaTitulo = celdas[0].querySelector('.celda-titulo') || celdas[0];
  document.getElementById('modalDetalleTitulo').textContent = celdaTitulo.textContent.trim() || 'Detalle';
  document.getElementById('modalDetalleCuerpo').innerHTML = items || '<p class="vista-ayuda">Sin más datos.</p>';
  document.getElementById('modalDetalleFila').classList.remove('oculto');
}

function cerrarDetalleFilaMovil() {
  document.getElementById('modalDetalleFila').classList.add('oculto');
}

// Botones genericos "Nuevo" / "Cancelar" de cada formulario.
const ABRIR_FORMULARIO_NUEVO = {
  servicios: () => abrirFormularioServicio(null),
  secciones: () => abrirFormularioSeccion(null),
  clientes: () => abrirFormularioCliente(null),
  vehiculos: () => abrirFormularioVehiculo(null),
  empleados: () => abrirFormularioEmpleado(null),
  citas: () => abrirFormularioCita(null),
  usuarios: () => abrirFormularioUsuarioNuevo(),
  socios: () => abrirFormularioSocio(null),
};

// H#4: dueño/rol de la cuenta logueada en este panel, para mostrar u
// ocultar las acciones de "cuentas del panel" que solo el Dueño puede
// hacer (el backend ya lo exige de todas formas, ver soloDueno en
// usuariosAdminRoutes.js: esto es solo para no ofrecer un boton que
// de todas formas va a devolver 403).
function obtenerUsuarioActual() {
  return JSON.parse(localStorage.getItem(USUARIO_KEY) || 'null');
}

function inicializarBotonesFormulario() {
  document.querySelectorAll('[data-abrir-form]').forEach((boton) => {
    boton.addEventListener('click', () => ABRIR_FORMULARIO_NUEVO[boton.dataset.abrirForm]());
  });
  document.querySelectorAll('[data-cerrar-form]').forEach((boton) => {
    boton.addEventListener('click', (evento) => evento.target.closest('.formulario').classList.add('oculto'));
  });
}

// ---------- caches compartidos (para llenar los <select>) ----------

let clientesCache = [];
let empleadosCache = [];
let usuariosCache = []; // H#4: cuentas del panel (dueño/empleado)

async function asegurarClientes() {
  if (!clientesCache.length) clientesCache = await peticion('/api/admin/clientes');
  return clientesCache;
}

async function asegurarEmpleados() {
  if (!empleadosCache.length) empleadosCache = await peticion('/api/admin/empleados?activos=1');
  return empleadosCache;
}

function llenarSelect(select, opciones, { valorActual, textoVacio } = {}) {
  select.innerHTML =
    (textoVacio ? `<option value="">${textoVacio}</option>` : '') +
    opciones.map((op) => `<option value="${op.valor}">${escaparTexto(op.texto)}</option>`).join('');
  if (valorActual !== undefined) select.value = valorActual;
}

// ================= SERVICIOS (H#13) =================

async function cargarServiciosAdmin() {
  const lista = await peticion('/api/admin/servicios');
  renderizarServicios(lista);
}

function renderizarServicios(lista) {
  const tbody = document.querySelector('#tablaServicios tbody');
  tbody.innerHTML = lista.length
    ? lista.map((s) => `
        <tr>
          <td>${escaparTexto(s.Nombre)}</td>
          <td>₡${formatoMoneda(s.Precio)}</td>
          <td>${s.DuracionMinutos} min</td>
          <td><span class="etiqueta ${s.Activo ? 'etiqueta--si' : 'etiqueta--no'}">${s.Activo ? 'Sí' : 'No'}</span></td>
          <td>
            <button class="btn btn--pequeno btn--texto" data-editar="${s.ServicioID}" title="Editar"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn--pequeno btn--peligro" data-desactivar="${s.ServicioID}" title="Desactivar"><i class="fa-solid fa-ban"></i></button>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="5">No hay servicios todavía.</td></tr>';

  tbody.querySelectorAll('[data-editar]').forEach((boton) => boton.addEventListener('click', () => {
    abrirFormularioServicio(lista.find((s) => s.ServicioID === Number(boton.dataset.editar)));
  }));
  tbody.querySelectorAll('[data-desactivar]').forEach((boton) => boton.addEventListener('click', async () => {
    if (!confirm('¿Desactivar este servicio? Ya no se mostrará en el sitio público.')) return;
    try {
      await peticion(`/api/admin/servicios/${boton.dataset.desactivar}`, { method: 'DELETE' });
      mostrarToast('Servicio desactivado.');
      cargarServiciosAdmin();
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  }));
}

function abrirFormularioServicio(servicio) {
  const form = document.getElementById('formServicios');
  form.reset();
  limpiarErrores(form);
  form.elements.id.value = servicio ? servicio.ServicioID : '';
  form.querySelector('.formulario__titulo').textContent = servicio ? 'Editar servicio' : 'Nuevo servicio';
  form.elements.activo.checked = servicio ? Boolean(servicio.Activo) : true;
  if (servicio) {
    form.elements.nombre.value = servicio.Nombre;
    form.elements.descripcion.value = servicio.Descripcion || '';
    form.elements.precio.value = servicio.Precio;
    form.elements.duracionMinutos.value = servicio.DuracionMinutos;
  }
  form.classList.remove('oculto');
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('formServicios').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const datos = leerFormulario(form);
    const id = datos.id;
    delete datos.id;
    datos.precio = Number(datos.precio);
    datos.duracionMinutos = Number(datos.duracionMinutos);
    try {
      await peticion(id ? `/api/admin/servicios/${id}` : '/api/admin/servicios', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(datos),
      });
      mostrarToast('Servicio guardado.');
      form.classList.add('oculto');
      cargarServiciosAdmin();
    } catch (error) {
      mostrarErroresCampos(form, error.campos);
      if (!error.campos) mostrarToast(error.message, 'error');
    }
  });
});

// ================= COTIZACIONES (H#15) =================

async function cargarCotizacionesAdmin() {
  const lista = await peticion('/api/admin/cotizaciones');
  const tbody = document.querySelector('#tablaCotizaciones tbody');
  tbody.innerHTML = lista.length
    ? lista.map((c) => `
        <tr>
          <td>${formatoFechaLegible(c.FechaSolicitud)}</td>
          <td>${escaparTexto(c.Nombre)}</td>
          <td>${escaparTexto(c.Telefono)}</td>
          <td>${escaparTexto(c.NombreServicio || '—')}</td>
          <td>${escaparTexto(c.Mensaje || '—')}</td>
          <td>
            <select class="select-estado" data-cambiar-estado="${c.CotizacionID}">
              ${['Pendiente', 'Contactado', 'Cerrada'].map((estado) => `<option value="${estado}" ${estado === c.Estado ? 'selected' : ''}>${estado}</option>`).join('')}
            </select>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="6">Todavía no hay cotizaciones.</td></tr>';

  tbody.querySelectorAll('[data-cambiar-estado]').forEach((select) => select.addEventListener('change', async () => {
    try {
      await peticion(`/api/admin/cotizaciones/${select.dataset.cambiarEstado}/estado`, {
        method: 'PUT',
        body: JSON.stringify({ estado: select.value }),
      });
      mostrarToast('Estado actualizado.');
    } catch (error) {
      mostrarToast(error.message, 'error');
      cargarCotizacionesAdmin();
    }
  }));
}

// ================= PEDIDOS (H#22, H#23): cotizador carrito =================
// Estos pedidos se crean desde el sitio publico (cotizador tipo carrito,
// logueado o invitado) y NUNCA desde aqui: el panel solo los lista y les
// cambia el Estado, que es justo lo que el cliente ve como "seguimiento".

const ESTADOS_PEDIDO = ['En revision', 'Reserva confirmada', 'Reserva realizada', 'Servicio hecho', 'Cancelada', 'Pagada'];

async function cargarPedidosAdmin() {
  const lista = await peticion('/api/admin/pedidos');
  const tbody = document.querySelector('#tablaPedidos tbody');
  tbody.innerHTML = lista.length
    ? lista.map((p) => `
        <tr>
          <td>${formatoFechaLegible(p.FechaCreacion)}</td>
          <td>${escaparTexto(p.CodigoSeguimiento)}</td>
          <td>${escaparTexto(p.NombreCliente)}</td>
          <td><span class="etiqueta ${p.EsInvitado ? 'etiqueta--no' : 'etiqueta--si'}">${p.EsInvitado ? 'Invitado' : 'Con cuenta'}</span></td>
          <td>
            <select class="select-estado" data-cambiar-estado="${p.PedidoID}">
              ${ESTADOS_PEDIDO.map((estado) => `<option value="${estado}" ${estado === p.Estado ? 'selected' : ''}>${estado}</option>`).join('')}
            </select>
          </td>
          <td>
            <button class="btn btn--pequeno btn--texto" data-ver-detalle-pedido="${p.PedidoID}" title="Ver vehículos y servicios"><i class="fa-solid fa-list"></i></button>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="6">Todavía no hay pedidos.</td></tr>';

  tbody.querySelectorAll('[data-cambiar-estado]').forEach((select) => select.addEventListener('change', async () => {
    try {
      await peticion(`/api/admin/pedidos/${select.dataset.cambiarEstado}/estado`, {
        method: 'PUT',
        body: JSON.stringify({ estado: select.value }),
      });
      mostrarToast('Estado del pedido actualizado.');
    } catch (error) {
      mostrarToast(error.message, 'error');
      cargarPedidosAdmin();
    }
  }));

  tbody.querySelectorAll('[data-ver-detalle-pedido]').forEach((boton) => boton.addEventListener('click', () => {
    abrirDetallePedido(Number(boton.dataset.verDetallePedido));
  }));
}

async function abrirDetallePedido(pedidoId) {
  try {
    const detalle = await peticion(`/api/admin/pedidos/${pedidoId}/detalle`);

    document.getElementById('detallePedidoCodigo').textContent = detalle.CodigoSeguimiento;
    document.getElementById('detallePedidoCliente').textContent =
      `${detalle.NombreCliente}${detalle.TelefonoCliente ? ' · ' + detalle.TelefonoCliente : ''}${detalle.Notas ? ' · Notas: ' + detalle.Notas : ''}`;

    // Ubicacion que el cliente eligio en el checkout (mas la direccion exacta,
    // que viene descifrada desde el repositorio). Pedidos viejos no la tienen.
    const zona = [detalle.Nivel3Nombre, detalle.Nivel2Nombre, detalle.Nivel1Nombre, detalle.PaisNombre].filter(Boolean).join(', ');
    document.getElementById('detallePedidoUbicacion').textContent = zona
      ? `Ubicación: ${zona}${detalle.OtrasSenas ? ' · Señas: ' + detalle.OtrasSenas : ''}`
      : 'Ubicación: sin registrar (pedido anterior a esta función).';

    const lista = document.getElementById('listaDetallePedido');
    lista.innerHTML = (detalle.items || []).length
      ? detalle.items.map((item) => `
          <li>
            <span>${escaparTexto(item.Marca)} ${escaparTexto(item.Modelo)} (${escaparTexto(item.Placa)}) · ${escaparTexto(item.NombreServicio)}</span>
            <span>₡${formatoMoneda(item.PrecioAplicado)}</span>
          </li>
        `).join('')
      : '<li>Este pedido no tiene items.</li>';

    const total = (detalle.items || []).reduce((suma, item) => suma + Number(item.PrecioAplicado), 0);
    document.getElementById('detallePedidoTotal').textContent = `₡${formatoMoneda(total)}`;

    document.getElementById('detallePedido').classList.remove('oculto');
  } catch (error) {
    mostrarToast(error.message, 'error');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btnCerrarDetallePedido').addEventListener('click', () => {
    document.getElementById('detallePedido').classList.add('oculto');
  });
});

// ================= SECCIONES (H#14) =================

async function cargarSeccionesAdmin() {
  const lista = await peticion('/api/admin/secciones');
  const tbody = document.querySelector('#tablaSecciones tbody');
  tbody.innerHTML = lista.length
    ? lista.map((s) => `
        <tr>
          <td>${s.Orden}</td>
          <td>${escaparTexto(s.Nombre)}</td>
          <td>${escaparTexto(s.Slug)}</td>
          <td><span class="etiqueta ${s.Visible ? 'etiqueta--si' : 'etiqueta--no'}">${s.Visible ? 'Sí' : 'No'}</span></td>
          <td>
            <button class="btn btn--pequeno btn--texto" data-editar="${s.SeccionID}" title="Editar"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn--pequeno btn--peligro" data-eliminar="${s.SeccionID}" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="5">No hay secciones todavía.</td></tr>';

  tbody.querySelectorAll('[data-editar]').forEach((boton) => boton.addEventListener('click', () => {
    abrirFormularioSeccion(lista.find((s) => s.SeccionID === Number(boton.dataset.editar)));
  }));
  tbody.querySelectorAll('[data-eliminar]').forEach((boton) => boton.addEventListener('click', async () => {
    if (!confirm('¿Eliminar esta sección del menú?')) return;
    try {
      await peticion(`/api/admin/secciones/${boton.dataset.eliminar}`, { method: 'DELETE' });
      mostrarToast('Sección eliminada.');
      cargarSeccionesAdmin();
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  }));
}

function abrirFormularioSeccion(seccion) {
  const form = document.getElementById('formSecciones');
  form.reset();
  limpiarErrores(form);
  form.elements.id.value = seccion ? seccion.SeccionID : '';
  form.querySelector('.formulario__titulo').textContent = seccion ? 'Editar sección' : 'Nueva sección';
  form.elements.visible.checked = seccion ? Boolean(seccion.Visible) : true;
  if (seccion) {
    form.elements.nombre.value = seccion.Nombre;
    form.elements.slug.value = seccion.Slug;
    form.elements.orden.value = seccion.Orden;
  } else {
    form.elements.orden.value = 0;
  }
  form.classList.remove('oculto');
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('formSecciones').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const datos = leerFormulario(form);
    const id = datos.id;
    delete datos.id;
    datos.orden = Number(datos.orden);
    try {
      await peticion(id ? `/api/admin/secciones/${id}` : '/api/admin/secciones', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(datos),
      });
      mostrarToast('Sección guardada.');
      form.classList.add('oculto');
      cargarSeccionesAdmin();
    } catch (error) {
      mostrarErroresCampos(form, error.campos);
      if (!error.campos) mostrarToast(error.message, 'error');
    }
  });
});

// ================= CLIENTES (H#16) =================

async function cargarClientesAdmin() {
  clientesCache = await peticion('/api/admin/clientes');
  const tbody = document.querySelector('#tablaClientes tbody');
  tbody.innerHTML = clientesCache.length
    ? clientesCache.map((c) => `
        <tr>
          <td>${escaparTexto(c.Nombre)}</td>
          <td>${escaparTexto(c.Telefono)}</td>
          <td>${escaparTexto(c.Email || '—')}</td>
          <td>${escaparTexto(c.Direccion || '—')}</td>
          <td>
            <button class="btn btn--pequeno btn--texto" data-editar="${c.ClienteID}" title="Editar"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn--pequeno btn--peligro" data-eliminar="${c.ClienteID}" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="5">No hay clientes todavía.</td></tr>';

  tbody.querySelectorAll('[data-editar]').forEach((boton) => boton.addEventListener('click', () => {
    abrirFormularioCliente(clientesCache.find((c) => c.ClienteID === Number(boton.dataset.editar)));
  }));
  tbody.querySelectorAll('[data-eliminar]').forEach((boton) => boton.addEventListener('click', async () => {
    if (!confirm('¿Eliminar este cliente?')) return;
    try {
      await peticion(`/api/admin/clientes/${boton.dataset.eliminar}`, { method: 'DELETE' });
      mostrarToast('Cliente eliminado.');
      cargarClientesAdmin();
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  }));
}

function abrirFormularioCliente(cliente) {
  const form = document.getElementById('formClientes');
  form.reset();
  limpiarErrores(form);
  form.elements.id.value = cliente ? cliente.ClienteID : '';
  form.querySelector('.formulario__titulo').textContent = cliente ? 'Editar cliente' : 'Nuevo cliente';
  if (cliente) {
    form.elements.nombre.value = cliente.Nombre;
    form.elements.telefono.value = cliente.Telefono;
    form.elements.email.value = cliente.Email || '';
    form.elements.direccion.value = cliente.Direccion || '';
  }
  form.classList.remove('oculto');
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('formClientes').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const datos = leerFormulario(form);
    const id = datos.id;
    delete datos.id;
    try {
      await peticion(id ? `/api/admin/clientes/${id}` : '/api/admin/clientes', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(datos),
      });
      mostrarToast('Cliente guardado.');
      form.classList.add('oculto');
      clientesCache = [];
      cargarClientesAdmin();
    } catch (error) {
      mostrarErroresCampos(form, error.campos);
      if (!error.campos) mostrarToast(error.message, 'error');
    }
  });
});

// ================= VEHICULOS (H#17) =================

async function cargarVehiculosAdmin() {
  await asegurarClientes();
  const lista = await peticion('/api/admin/vehiculos');
  const tbody = document.querySelector('#tablaVehiculos tbody');
  tbody.innerHTML = lista.length
    ? lista.map((v) => `
        <tr>
          <td>${escaparTexto(v.Placa)}</td>
          <td>${escaparTexto(v.Marca)} ${escaparTexto(v.Modelo)}</td>
          <td>${v.Anio || '—'}</td>
          <td>${escaparTexto(v.Color || '—')}</td>
          <td>${escaparTexto(v.NombreCliente)}</td>
          <td>
            <button class="btn btn--pequeno btn--texto" data-editar="${v.VehiculoID}" title="Editar"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn--pequeno btn--peligro" data-eliminar="${v.VehiculoID}" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="6">No hay vehículos todavía.</td></tr>';

  tbody.querySelectorAll('[data-editar]').forEach((boton) => boton.addEventListener('click', () => {
    abrirFormularioVehiculo(lista.find((v) => v.VehiculoID === Number(boton.dataset.editar)));
  }));
  tbody.querySelectorAll('[data-eliminar]').forEach((boton) => boton.addEventListener('click', async () => {
    if (!confirm('¿Eliminar este vehículo?')) return;
    try {
      await peticion(`/api/admin/vehiculos/${boton.dataset.eliminar}`, { method: 'DELETE' });
      mostrarToast('Vehículo eliminado.');
      cargarVehiculosAdmin();
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  }));
}

async function abrirFormularioVehiculo(vehiculo) {
  await asegurarClientes();
  const form = document.getElementById('formVehiculos');
  form.reset();
  limpiarErrores(form);
  llenarSelect(form.elements.clienteId, clientesCache.map((c) => ({ valor: c.ClienteID, texto: c.Nombre })), {
    valorActual: vehiculo ? vehiculo.ClienteID : '',
    textoVacio: 'Selecciona un cliente...',
  });
  form.elements.id.value = vehiculo ? vehiculo.VehiculoID : '';
  form.querySelector('.formulario__titulo').textContent = vehiculo ? 'Editar vehículo' : 'Nuevo vehículo';
  if (vehiculo) {
    form.elements.placa.value = vehiculo.Placa;
    form.elements.marca.value = vehiculo.Marca;
    form.elements.modelo.value = vehiculo.Modelo;
    form.elements.anio.value = vehiculo.Anio || '';
    form.elements.color.value = vehiculo.Color || '';
  }
  form.classList.remove('oculto');
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('formVehiculos').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const datos = leerFormulario(form);
    const id = datos.id;
    delete datos.id;
    datos.clienteId = Number(datos.clienteId);
    datos.anio = datos.anio ? Number(datos.anio) : null;
    try {
      await peticion(id ? `/api/admin/vehiculos/${id}` : '/api/admin/vehiculos', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(datos),
      });
      mostrarToast('Vehículo guardado.');
      form.classList.add('oculto');
      cargarVehiculosAdmin();
    } catch (error) {
      mostrarErroresCampos(form, error.campos);
      if (!error.campos) mostrarToast(error.message, 'error');
    }
  });
});

// ================= EMPLEADOS (H#18) =================

async function cargarEmpleadosAdmin() {
  const lista = await peticion('/api/admin/empleados');
  empleadosCache = lista.filter((e) => e.Activo);
  const tbody = document.querySelector('#tablaEmpleados tbody');
  tbody.innerHTML = lista.length
    ? lista.map((e) => `
        <tr>
          <td>${escaparTexto(e.Nombre)}</td>
          <td>${escaparTexto(e.Puesto || '—')}</td>
          <td>${escaparTexto(e.Telefono || '—')}</td>
          <td><span class="etiqueta ${e.Activo ? 'etiqueta--si' : 'etiqueta--no'}">${e.Activo ? 'Sí' : 'No'}</span></td>
          <td><button class="btn btn--pequeno btn--texto" data-editar="${e.EmpleadoID}" title="Editar"><i class="fa-solid fa-pen"></i></button></td>
        </tr>
      `).join('')
    : '<tr><td colspan="5">No hay empleados todavía.</td></tr>';

  tbody.querySelectorAll('[data-editar]').forEach((boton) => boton.addEventListener('click', () => {
    abrirFormularioEmpleado(lista.find((e) => e.EmpleadoID === Number(boton.dataset.editar)));
  }));
}

function abrirFormularioEmpleado(empleado) {
  const form = document.getElementById('formEmpleados');
  form.reset();
  limpiarErrores(form);
  form.elements.id.value = empleado ? empleado.EmpleadoID : '';
  form.querySelector('.formulario__titulo').textContent = empleado ? 'Editar empleado' : 'Nuevo empleado';
  form.elements.activo.checked = empleado ? Boolean(empleado.Activo) : true;
  if (empleado) {
    form.elements.nombre.value = empleado.Nombre;
    form.elements.puesto.value = empleado.Puesto || '';
    form.elements.telefono.value = empleado.Telefono || '';
  }
  form.classList.remove('oculto');
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('formEmpleados').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const datos = leerFormulario(form);
    const id = datos.id;
    delete datos.id;
    try {
      await peticion(id ? `/api/admin/empleados/${id}` : '/api/admin/empleados', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(datos),
      });
      mostrarToast('Empleado guardado.');
      form.classList.add('oculto');
      empleadosCache = [];
      cargarEmpleadosAdmin();
    } catch (error) {
      mostrarErroresCampos(form, error.campos);
      if (!error.campos) mostrarToast(error.message, 'error');
    }
  });
});

// ================= SOCIOS COMERCIALES (API en Python) =================
// El panel le habla a /api/admin/socios (Node, solo Dueño) y Node le pasa
// la peticion a la API de Python, que valida y guarda. Los errores de
// campo (cedula repetida, telefono mal escrito, etc.) vienen de Python con
// el mismo formato { mensaje, campos } que usa todo el panel.

let sociosCache = [];
let tiposSocioCache = null;

async function asegurarTiposSocio() {
  if (!tiposSocioCache) tiposSocioCache = await peticion('/api/admin/socios/tipos');
  return tiposSocioCache;
}

function leerFiltrosSocios() {
  const form = document.getElementById('formFiltrosSocios');
  const params = new URLSearchParams();
  ['buscar', 'tipo', 'estado'].forEach((nombre) => {
    const valor = form.elements[nombre].value.trim();
    if (valor) params.set(nombre, valor);
  });
  const texto = params.toString();
  return texto ? `?${texto}` : '';
}

async function cargarSociosAdmin() {
  const tipos = await asegurarTiposSocio();
  const filtroTipo = document.getElementById('sociosFiltroTipo');
  if (filtroTipo.options.length <= 1) {
    llenarSelect(filtroTipo, tipos.map((t) => ({ valor: t, texto: t })), { textoVacio: 'Todos' });
  }
  await buscarSocios();
}

async function buscarSocios() {
  sociosCache = await peticion(`/api/admin/socios${leerFiltrosSocios()}`);
  const tbody = document.querySelector('#tablaSocios tbody');
  tbody.innerHTML = sociosCache.length
    ? sociosCache.map((s) => `
        <tr>
          <td><span class="celda-titulo">${escaparTexto(s.nombre)}</span><small class="celda-sub">${escaparTexto(s.tipo)} · ${escaparTexto(s.cedulaJuridica)}</small></td>
          <td>${escaparTexto(s.correo)}<small class="celda-sub">${escaparTexto(s.telefono)}</small></td>
          <td>${escaparTexto(String(s.porcentaje))}%</td>
          <td><span class="etiqueta ${s.estado === 'Activo' ? 'etiqueta--si' : 'etiqueta--no'}">${escaparTexto(s.estado)}</span></td>
          <td class="celda-acciones">
            <button class="btn btn--pequeno btn--texto" data-editar-socio="${s.socioId}" title="Editar"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn--pequeno btn--texto" data-estado-socio="${s.socioId}" title="${s.estado === 'Activo' ? 'Desactivar' : 'Activar'}"><i class="fa-solid ${s.estado === 'Activo' ? 'fa-toggle-on' : 'fa-toggle-off'}"></i></button>
            <button class="btn btn--pequeno btn--peligro" data-eliminar-socio="${s.socioId}" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="5">No hay socios con esos filtros.</td></tr>';

  const buscarEnCache = (id) => sociosCache.find((s) => s.socioId === Number(id));

  tbody.querySelectorAll('[data-editar-socio]').forEach((boton) => boton.addEventListener('click', () => {
    abrirFormularioSocio(buscarEnCache(boton.dataset.editarSocio));
  }));

  tbody.querySelectorAll('[data-estado-socio]').forEach((boton) => boton.addEventListener('click', async () => {
    const socio = buscarEnCache(boton.dataset.estadoSocio);
    const nuevo = socio.estado === 'Activo' ? 'Inactivo' : 'Activo';
    try {
      await peticion(`/api/admin/socios/${socio.socioId}/estado`, { method: 'PATCH', body: JSON.stringify({ estado: nuevo }) });
      mostrarToast(`Socio ${nuevo === 'Activo' ? 'activado' : 'desactivado'}.`);
      buscarSocios();
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  }));

  tbody.querySelectorAll('[data-eliminar-socio]').forEach((boton) => boton.addEventListener('click', async () => {
    const socio = buscarEnCache(boton.dataset.eliminarSocio);
    if (socio.estado === 'Activo') {
      mostrarToast('Un socio activo no se puede eliminar. Desactívalo primero.', 'error');
      return;
    }
    if (!confirm(`¿Eliminar al socio "${socio.nombre}"? Esto no se puede deshacer.`)) return;
    try {
      await peticion(`/api/admin/socios/${socio.socioId}`, { method: 'DELETE' });
      mostrarToast('Socio eliminado.');
      buscarSocios();
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  }));
}

async function abrirFormularioSocio(socio) {
  const form = document.getElementById('formSocios');
  const tipos = await asegurarTiposSocio();
  llenarSelect(document.getElementById('sociosFormTipo'), tipos.map((t) => ({ valor: t, texto: t })), { textoVacio: 'Selecciona un tipo...' });
  form.reset();
  limpiarErrores(form);
  form.elements.id.value = socio ? socio.socioId : '';
  form.querySelector('.formulario__titulo').textContent = socio ? 'Editar socio' : 'Nuevo socio comercial';
  form.elements.activo.checked = socio ? socio.estado === 'Activo' : true;
  if (socio) {
    form.elements.nombre.value = socio.nombre;
    form.elements.tipo.value = socio.tipo;
    form.elements.cedulaJuridica.value = socio.cedulaJuridica;
    form.elements.correo.value = socio.correo;
    form.elements.telefono.value = socio.telefono;
    form.elements.porcentaje.value = socio.porcentaje;
  }
  form.classList.remove('oculto');
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('formFiltrosSocios').addEventListener('submit', (evento) => {
    evento.preventDefault();
    buscarSocios().catch((error) => mostrarToast(error.message, 'error'));
  });

  document.getElementById('btnLimpiarFiltrosSocios').addEventListener('click', () => {
    document.getElementById('formFiltrosSocios').reset();
    buscarSocios().catch((error) => mostrarToast(error.message, 'error'));
  });

  document.getElementById('formSocios').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const datos = leerFormulario(form);
    const id = datos.id;
    delete datos.id;
    datos.estado = datos.activo ? 'Activo' : 'Inactivo';
    delete datos.activo;
    // El numero se manda como texto: Python lo revisa y rechaza lo que no sea un porcentaje valido.
    try {
      await peticion(id ? `/api/admin/socios/${id}` : '/api/admin/socios', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(datos),
      });
      mostrarToast('Socio guardado.');
      form.classList.add('oculto');
      buscarSocios();
    } catch (error) {
      mostrarErroresCampos(form, error.campos);
      mostrarToast(error.message, 'error');
    }
  });
});

// ================= H#4: CUENTAS DEL PANEL (dueño/empleado) =================
// Lista: cualquier cuenta logueada. Crear/eliminar: solo "Dueño" (el
// backend ya lo exige, ver soloDueno en usuariosAdminRoutes.js).

async function cargarUsuariosAdmin() {
  usuariosCache = await peticion('/api/admin/usuarios');
  const esDueno = (obtenerUsuarioActual() || {}).Rol === 'Dueño';
  const miId = (obtenerUsuarioActual() || {}).UsuarioID;

  const tbody = document.querySelector('#tablaUsuarios tbody');
  tbody.innerHTML = usuariosCache.length
    ? usuariosCache.map((u) => `
        <tr>
          <td>${escaparTexto(u.Correo)}</td>
          <td><span class="etiqueta ${u.Rol === 'Dueño' ? 'etiqueta--si' : 'etiqueta--no'}">${escaparTexto(u.Rol)}</span></td>
          <td>
            ${esDueno && u.UsuarioID !== miId
              ? `<button class="btn btn--pequeno btn--peligro" data-eliminar="${u.UsuarioID}" title="Eliminar"><i class="fa-solid fa-trash"></i></button>`
              : ''}
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="3">No hay cuentas todavía.</td></tr>';

  tbody.querySelectorAll('[data-eliminar]').forEach((boton) => boton.addEventListener('click', async () => {
    const usuario = usuariosCache.find((u) => u.UsuarioID === Number(boton.dataset.eliminar));
    if (!confirm(`¿Eliminar la cuenta "${usuario ? usuario.Correo : ''}"? Ya no podrá entrar al panel.`)) return;
    try {
      await peticion(`/api/admin/usuarios/${boton.dataset.eliminar}`, { method: 'DELETE' });
      mostrarToast('Cuenta eliminada.');
      cargarUsuariosAdmin();
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  }));
}

function abrirFormularioUsuarioNuevo() {
  const form = document.getElementById('formUsuarios');
  form.reset();
  limpiarErrores(form);
  document.getElementById('alertaClaveTemporal').classList.add('oculto');
  form.classList.remove('oculto');
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('formUsuarios').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const datos = leerFormulario(form);

    const boton = form.querySelector('button[type="submit"]');
    boton.disabled = true;

    try {
      // Devuelve { usuario, claveTemporal }: la claveTemporal SOLO se
      // puede ver aqui, en esta respuesta (ver usuariosService.crear).
      const resultado = await peticion('/api/admin/usuarios', {
        method: 'POST',
        body: JSON.stringify(datos),
      });
      form.classList.add('oculto');
      mostrarToast('Cuenta creada.');

      document.getElementById('valorClaveTemporal').textContent = resultado.claveTemporal;
      document.getElementById('alertaClaveTemporal').classList.remove('oculto');

      cargarUsuariosAdmin();
    } catch (error) {
      mostrarErroresCampos(form, error.campos);
      if (!error.campos) mostrarToast(error.message, 'error');
    } finally {
      boton.disabled = false;
    }
  });

  document.getElementById('btnCopiarClaveTemporal').addEventListener('click', async () => {
    const texto = document.getElementById('valorClaveTemporal').textContent;
    try {
      await navigator.clipboard.writeText(texto);
      mostrarToast('Clave copiada.');
    } catch (error) {
      mostrarToast('No se pudo copiar. Selecciónala a mano.', 'error');
    }
  });

  document.getElementById('btnCerrarClaveTemporal').addEventListener('click', () => {
    document.getElementById('alertaClaveTemporal').classList.add('oculto');
    document.getElementById('valorClaveTemporal').textContent = '';
  });
});

// ================= H#4: desbloqueo rapido con huella (Android) =================
// Mismo mecanismo que ../scripts.js (ver ese archivo para la nota
// completa sobre BiometricAuthNative): llamada directa al puente
// nativo de Capacitor, sin bundler ni el paquete de npm cargado aqui.
// Se duplica a proposito porque el panel y el sitio publico son dos
// frontends separados que no comparten JS.

function pluginBiometriaNativo() {
  const cap = window.Capacitor;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform() || !cap.Plugins) return null;
  return cap.Plugins.BiometricAuthNative || null;
}

async function biometriaDisponible() {
  const plugin = pluginBiometriaNativo();
  if (!plugin) return false;
  try {
    const resultado = await plugin.checkBiometry();
    return !!(resultado && resultado.isAvailable);
  } catch (error) {
    console.error(error);
    return false;
  }
}

async function pedirHuella(motivo) {
  const plugin = pluginBiometriaNativo();
  if (!plugin) return false;
  try {
    await plugin.internalAuthenticate({
      reason: motivo,
      androidTitle: 'AutoStyle Detailing',
      androidSubtitle: motivo,
      androidBiometryStrength: 1, // "strong" (huella/rostro reales)
    });
    return true;
  } catch (error) {
    return false;
  }
}

async function actualizarFilaBiometriaAdmin() {
  const fila = document.getElementById('filaBiometriaAdmin');
  const toggle = document.getElementById('toggleBiometriaAdmin');
  if (!fila || !toggle) return;

  if (!(await biometriaDisponible())) {
    fila.classList.add('oculto');
    return;
  }
  fila.classList.remove('oculto');
  toggle.checked = localStorage.getItem('autostyle_admin_biometria') === '1';
}

function inicializarBiometriaAdmin() {
  const toggle = document.getElementById('toggleBiometriaAdmin');
  const errorEl = document.getElementById('errorBiometriaAdmin');
  if (!toggle) return;

  toggle.addEventListener('change', async () => {
    errorEl.textContent = '';

    if (toggle.checked) {
      const ok = await pedirHuella('Confirma tu huella para activar el desbloqueo rápido');
      if (!ok) {
        toggle.checked = false;
        errorEl.textContent = 'No se pudo confirmar tu huella. Intenta de nuevo.';
        return;
      }
      localStorage.setItem('autostyle_admin_biometria', '1');
    } else {
      localStorage.removeItem('autostyle_admin_biometria');
    }
  });
}

/* ==========================================================
   HU5: Google Authenticator / TOTP opcional, lado del panel (dueño o
   empleado). Mismo patron que el sitio publico del cliente
   (public/scripts.js): el interruptor NO activa/desactiva nada por si
   solo, solo abre el panel correspondiente - la activacion/
   desactivacion de verdad queda en manos de los botones "Confirmar".
   ========================================================== */

// Se llama cada vez que se entra a la vista Seguridad (ver
// cargarSeguridadAdmin): refleja el TotpHabilitado que trae la sesion
// guardada y cierra cualquier panel que hubiera quedado abierto.
function actualizarFilaTotpAdmin() {
  const toggle = document.getElementById('toggleTotpAdmin');
  if (!toggle) return;

  const usuario = obtenerUsuarioActual();
  toggle.checked = !!(usuario && usuario.TotpHabilitado);
  document.getElementById('panelActivarTotpAdmin').classList.add('oculto');
  document.getElementById('panelDesactivarTotpAdmin').classList.add('oculto');
  document.getElementById('errorTotpAdmin').textContent = '';
}

// El listener se pone UNA SOLA VEZ (ver DOMContentLoaded), igual que
// inicializarBiometriaAdmin.
function inicializarTotpAdmin() {
  const toggle = document.getElementById('toggleTotpAdmin');
  const errorEl = document.getElementById('errorTotpAdmin');
  if (!toggle) return;

  const panelActivar = document.getElementById('panelActivarTotpAdmin');
  const panelDesactivar = document.getElementById('panelDesactivarTotpAdmin');

  toggle.addEventListener('change', async () => {
    errorEl.textContent = '';

    if (toggle.checked) {
      // Todavia NO queda activado: solo se genera el QR y se abre el
      // panel para confirmar con el primer codigo (ver
      // btnConfirmarActivarTotpAdmin).
      panelDesactivar.classList.add('oculto');
      document.getElementById('totpConfirmarCodigoAdmin').value = '';
      document.getElementById('errorActivarTotpAdmin').textContent = '';

      try {
        const cuerpo = await peticion('/api/admin/auth/totp-iniciar', { method: 'POST' });
        document.getElementById('totpQrAdmin').src = cuerpo.qr;
        document.getElementById('totpSecretoAdmin').textContent = cuerpo.secreto;
        panelActivar.classList.remove('oculto');
      } catch (error) {
        if (!error.sesionVencida) errorEl.textContent = 'No pudimos generar el código QR. Intenta de nuevo.';
        toggle.checked = false; // vuelve al estado real: no se activo nada
      }
    } else {
      // Apagarlo de verdad pide la clave actual (cambio de seguridad
      // sensible, no basta con estar logueado).
      panelActivar.classList.add('oculto');
      document.getElementById('totpClaveDesactivarAdmin').value = '';
      document.getElementById('errorDesactivarTotpAdmin').textContent = '';
      panelDesactivar.classList.remove('oculto');
    }
  });

  document.getElementById('btnCancelarActivarTotpAdmin').addEventListener('click', () => {
    panelActivar.classList.add('oculto');
    const usuario = obtenerUsuarioActual();
    toggle.checked = !!(usuario && usuario.TotpHabilitado); // nunca se confirmo: vuelve a "apagado"
  });

  document.getElementById('btnCancelarDesactivarTotpAdmin').addEventListener('click', () => {
    panelDesactivar.classList.add('oculto');
    const usuario = obtenerUsuarioActual();
    toggle.checked = !!(usuario && usuario.TotpHabilitado); // nunca se confirmo: vuelve a "encendido"
  });

  document.getElementById('btnConfirmarActivarTotpAdmin').addEventListener('click', async () => {
    const errorActivarEl = document.getElementById('errorActivarTotpAdmin');
    errorActivarEl.textContent = '';

    const codigo = document.getElementById('totpConfirmarCodigoAdmin').value.trim();
    if (codigo.length !== 6) {
      errorActivarEl.textContent = 'Escribe el código completo de 6 dígitos.';
      return;
    }

    const boton = document.getElementById('btnConfirmarActivarTotpAdmin');
    boton.disabled = true;

    try {
      const cuerpo = await peticion('/api/admin/auth/totp-confirmar-activacion', {
        method: 'POST',
        body: JSON.stringify({ codigo }),
      });

      const usuario = obtenerUsuarioActual();
      if (usuario) {
        usuario.TotpHabilitado = true;
        localStorage.setItem(USUARIO_KEY, JSON.stringify(usuario));
      }
      panelActivar.classList.add('oculto');
      toggle.checked = true;
      mostrarToast(cuerpo.mensaje || 'Google Authenticator fue activado.');
    } catch (error) {
      if (!error.sesionVencida) errorActivarEl.textContent = error.message || 'El código no es válido.';
    } finally {
      boton.disabled = false;
    }
  });

  document.getElementById('btnConfirmarDesactivarTotpAdmin').addEventListener('click', async () => {
    const errorDesactivarEl = document.getElementById('errorDesactivarTotpAdmin');
    errorDesactivarEl.textContent = '';

    const claveActual = document.getElementById('totpClaveDesactivarAdmin').value;
    if (!claveActual) {
      errorDesactivarEl.textContent = 'Escribe tu clave actual.';
      return;
    }

    const boton = document.getElementById('btnConfirmarDesactivarTotpAdmin');
    boton.disabled = true;

    try {
      const cuerpo = await peticion('/api/admin/auth/totp-desactivar', {
        method: 'PUT',
        body: JSON.stringify({ claveActual }),
      });

      const usuario = obtenerUsuarioActual();
      if (usuario) {
        usuario.TotpHabilitado = false;
        localStorage.setItem(USUARIO_KEY, JSON.stringify(usuario));
      }
      panelDesactivar.classList.add('oculto');
      toggle.checked = false;
      mostrarToast(cuerpo.mensaje || 'Google Authenticator fue desactivado.');
    } catch (error) {
      if (!error.sesionVencida) errorDesactivarEl.textContent = error.message || 'No se pudo desactivar.';
    } finally {
      boton.disabled = false;
    }
  });
}

// ================= CITAS (H#18) y CitaDetalle (H#19) =================

async function cargarCitasAdmin() {
  const lista = await peticion('/api/admin/citas');
  const tbody = document.querySelector('#tablaCitas tbody');
  tbody.innerHTML = lista.length
    ? lista.map((c) => `
        <tr>
          <td>${formatoFechaLegible(c.FechaHora)}</td>
          <td>${escaparTexto(c.NombreCliente)}</td>
          <td>${escaparTexto(c.Placa)} (${escaparTexto(c.Marca)} ${escaparTexto(c.Modelo)})</td>
          <td>${escaparTexto(c.NombreEmpleado)}</td>
          <td>
            <select class="select-estado" data-cambiar-estado="${c.CitaID}">
              ${['Programada', 'En proceso', 'Completada', 'Cancelada'].map((estado) => `<option value="${estado}" ${estado === c.Estado ? 'selected' : ''}>${estado}</option>`).join('')}
            </select>
          </td>
          <td>
            <button class="btn btn--pequeno btn--texto" data-editar="${c.CitaID}" title="Editar"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn--pequeno btn--texto" data-ver-detalle="${c.CitaID}" title="Servicios de la cita"><i class="fa-solid fa-list"></i></button>
            ${c.Estado === 'Completada' ? `<button class="btn btn--pequeno btn--exito" data-facturar="${c.CitaID}" title="Generar factura"><i class="fa-solid fa-file-invoice-dollar"></i></button>` : ''}
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="6">No hay citas todavía.</td></tr>';

  tbody.querySelectorAll('[data-editar]').forEach((boton) => boton.addEventListener('click', () => {
    abrirFormularioCita(lista.find((c) => c.CitaID === Number(boton.dataset.editar)));
  }));
  tbody.querySelectorAll('[data-cambiar-estado]').forEach((select) => select.addEventListener('change', async () => {
    try {
      await peticion(`/api/admin/citas/${select.dataset.cambiarEstado}/estado`, {
        method: 'PUT',
        body: JSON.stringify({ estado: select.value }),
      });
      mostrarToast('Estado de la cita actualizado.');
      cargarCitasAdmin();
    } catch (error) {
      mostrarToast(error.message, 'error');
      cargarCitasAdmin();
    }
  }));
  tbody.querySelectorAll('[data-ver-detalle]').forEach((boton) => boton.addEventListener('click', () => {
    abrirDetalleCita(Number(boton.dataset.verDetalle));
  }));
  tbody.querySelectorAll('[data-facturar]').forEach((boton) => boton.addEventListener('click', () => {
    facturarCita(Number(boton.dataset.facturar));
  }));
}

async function abrirFormularioCita(cita) {
  await asegurarClientes();
  await asegurarEmpleados();

  const form = document.getElementById('formCitas');
  form.reset();
  limpiarErrores(form);
  document.getElementById('detalleCita').classList.add('oculto');

  llenarSelect(form.elements.clienteId, clientesCache.map((c) => ({ valor: c.ClienteID, texto: c.Nombre })), {
    valorActual: cita ? cita.ClienteID : '',
    textoVacio: 'Selecciona un cliente...',
  });
  llenarSelect(form.elements.empleadoId, empleadosCache.map((e) => ({ valor: e.EmpleadoID, texto: e.Nombre })), {
    valorActual: cita ? cita.EmpleadoID : '',
    textoVacio: 'Selecciona un empleado...',
  });

  if (cita && cita.ClienteID) {
    const vehiculos = await peticion(`/api/admin/vehiculos?clienteId=${cita.ClienteID}`);
    llenarSelect(form.elements.vehiculoId, vehiculos.map((v) => ({ valor: v.VehiculoID, texto: `${v.Placa} - ${v.Marca} ${v.Modelo}` })), {
      valorActual: cita.VehiculoID,
      textoVacio: 'Selecciona un vehículo...',
    });
  } else {
    llenarSelect(form.elements.vehiculoId, [], { textoVacio: 'Primero elige un cliente...' });
  }

  form.elements.id.value = cita ? cita.CitaID : '';
  form.querySelector('.formulario__titulo').textContent = cita ? 'Editar cita' : 'Nueva cita';
  if (cita) {
    form.elements.fechaHora.value = aFormatoInputFecha(cita.FechaHora);
    form.elements.notas.value = cita.Notas || '';
  }
  form.classList.remove('oculto');
}

document.addEventListener('DOMContentLoaded', () => {
  // Cuando cambia el cliente elegido, recarga los vehiculos de ESE cliente.
  document.getElementById('citaClienteId').addEventListener('change', async (evento) => {
    const clienteId = evento.target.value;
    const vehiculoSelect = document.getElementById('citaVehiculoId');
    if (!clienteId) {
      llenarSelect(vehiculoSelect, [], { textoVacio: 'Primero elige un cliente...' });
      return;
    }
    const vehiculos = await peticion(`/api/admin/vehiculos?clienteId=${clienteId}`);
    llenarSelect(vehiculoSelect, vehiculos.map((v) => ({ valor: v.VehiculoID, texto: `${v.Placa} - ${v.Marca} ${v.Modelo}` })), {
      textoVacio: vehiculos.length ? 'Selecciona un vehículo...' : 'Este cliente no tiene vehículos registrados',
    });
  });

  document.getElementById('formCitas').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    const datos = leerFormulario(form);
    const id = datos.id;
    delete datos.id;
    datos.clienteId = Number(datos.clienteId);
    datos.vehiculoId = Number(datos.vehiculoId);
    datos.empleadoId = Number(datos.empleadoId);
    try {
      await peticion(id ? `/api/admin/citas/${id}` : '/api/admin/citas', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(datos),
      });
      mostrarToast('Cita guardada.');
      form.classList.add('oculto');
      cargarCitasAdmin();
    } catch (error) {
      mostrarErroresCampos(form, error.campos);
      if (!error.campos) mostrarToast(error.message, 'error');
    }
  });

  document.getElementById('btnCerrarDetalleCita').addEventListener('click', () => {
    document.getElementById('detalleCita').classList.add('oculto');
  });
  document.getElementById('btnAgregarServicioCita').addEventListener('click', agregarServicioACitaActual);
});

let citaDetalleActualId = null;

async function abrirDetalleCita(citaId) {
  citaDetalleActualId = citaId;
  document.getElementById('formCitas').classList.add('oculto');
  document.getElementById('detalleCitaId').textContent = citaId;

  // El selector de "agregar servicio" usa la lista publica de servicios
  // activos (son los unicos que tiene sentido ofrecer en una cita nueva).
  const servicios = await peticion('/api/servicios');
  llenarSelect(document.getElementById('detalleCitaServicio'), servicios.map((s) => ({ valor: s.ServicioID, texto: `${s.Nombre} (₡${formatoMoneda(s.Precio)})` })));

  await refrescarDetalleCita();
  document.getElementById('detalleCita').classList.remove('oculto');
}

async function refrescarDetalleCita() {
  const detalle = await peticion(`/api/admin/citas/${citaDetalleActualId}/detalle`);
  const lista = document.getElementById('listaDetalleCita');
  lista.innerHTML = detalle.length
    ? detalle.map((d) => `
        <li>
          <span>${escaparTexto(d.NombreServicio)} - ₡${formatoMoneda(d.PrecioAplicado)}</span>
          <button class="btn btn--pequeno btn--peligro" data-quitar="${d.CitaDetalleID}"><i class="fa-solid fa-trash"></i></button>
        </li>
      `).join('')
    : '<li>Esta cita todavía no tiene servicios agregados.</li>';

  const subtotal = detalle.reduce((suma, d) => suma + Number(d.PrecioAplicado), 0);
  document.getElementById('detalleCitaSubtotal').textContent = `₡${formatoMoneda(subtotal)}`;

  lista.querySelectorAll('[data-quitar]').forEach((boton) => boton.addEventListener('click', async () => {
    try {
      await peticion(`/api/admin/citas/${citaDetalleActualId}/detalle/${boton.dataset.quitar}`, { method: 'DELETE' });
      refrescarDetalleCita();
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  }));
}

async function agregarServicioACitaActual() {
  const servicioId = Number(document.getElementById('detalleCitaServicio').value);
  if (!servicioId) return;
  try {
    await peticion(`/api/admin/citas/${citaDetalleActualId}/detalle`, {
      method: 'POST',
      body: JSON.stringify({ servicioId }),
    });
    mostrarToast('Servicio agregado a la cita.');
    refrescarDetalleCita();
  } catch (error) {
    mostrarToast(error.message, 'error');
  }
}

async function facturarCita(citaId) {
  const metodoPago = prompt('¿Cómo pagó? Escribe: Efectivo, Tarjeta o Sinpe', 'Efectivo');
  if (!metodoPago) return;
  try {
    await peticion('/api/admin/facturas', {
      method: 'POST',
      body: JSON.stringify({ citaId, metodoPago }),
    });
    mostrarToast('Factura generada.');
    cargarCitasAdmin();
  } catch (error) {
    mostrarToast(error.message, 'error');
  }
}

// ================= FACTURAS (H#20) =================

async function cargarFacturasAdmin() {
  const lista = await peticion('/api/admin/facturas');
  const tbody = document.querySelector('#tablaFacturas tbody');
  tbody.innerHTML = lista.length
    ? lista.map((f) => `
        <tr>
          <td>${formatoFechaLegible(f.FechaEmision)}</td>
          <td>${escaparTexto(f.NombreCliente)}</td>
          <td>${escaparTexto(f.Placa)}</td>
          <td>₡${formatoMoneda(f.Subtotal)}</td>
          <td>₡${formatoMoneda(f.Impuesto)}</td>
          <td>₡${formatoMoneda(f.Total)}</td>
          <td>${escaparTexto(f.MetodoPago)}</td>
          <td><span class="etiqueta etiqueta--${aClaseEstado(f.EstadoPago)}">${escaparTexto(f.EstadoPago)}</span></td>
          <td>${f.EstadoPago === 'Pendiente' ? `<button class="btn btn--pequeno btn--exito" data-pagar="${f.FacturaID}">Marcar pagada</button>` : ''}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="9">No hay facturas todavía.</td></tr>';

  tbody.querySelectorAll('[data-pagar]').forEach((boton) => boton.addEventListener('click', async () => {
    try {
      await peticion(`/api/admin/facturas/${boton.dataset.pagar}/pagar`, { method: 'PUT' });
      mostrarToast('Factura marcada como pagada.');
      cargarFacturasAdmin();
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  }));
}

// ================= BITACORA (H7) =================
// Solo lectura: nadie crea/edita/borra filas de Bitacora desde aqui,
// eso lo hacen los triggers de la base de datos solos. Esta vista
// solo consulta y pinta.

let bitacoraPaginaActual = 1;
let bitacoraFiltrosCargados = false;

function etiquetaAccionBitacora(accion) {
  // Mismas acciones que clasifica sql/migracion_bitacora_triggers.sql.
  const MAPA = {
    INSERT: 'Creado',
    UPDATE: 'Editado',
    DELETE: 'Eliminado',
    LoginExitoso: 'Inicio de sesión',
    CambioClave: 'Cambio de clave',
    IntentoFallido: 'Intento fallido',
    CuentaBloqueada: 'Cuenta bloqueada',
    SolicitudRecuperacion: 'Pidió recuperar clave',
    TotpActivado: 'Activó Google Authenticator',
    TotpDesactivado: 'Desactivó Google Authenticator',
  };
  return MAPA[accion] || accion;
}

function aClaseAccionBitacora(accion) {
  if (accion === 'DELETE' || accion === 'CuentaBloqueada' || accion === 'IntentoFallido') return 'no';
  if (accion === 'INSERT' || accion === 'LoginExitoso' || accion === 'TotpActivado') return 'si';
  return 'en-proceso';
}

// Llena los <select> de Tabla/Accion con lo que de verdad existe hoy
// en la Bitacora (asi nunca se desactualizan a mano). Solo se pide
// una vez por visita al panel: la lista de tablas/acciones no cambia
// a cada rato.
async function cargarFiltrosBitacora() {
  if (bitacoraFiltrosCargados) return;
  const { tablas, acciones } = await peticion('/api/admin/bitacora/filtros');

  const selectTabla = document.getElementById('bitacoraFiltroTabla');
  tablas.forEach((tabla) => {
    const opcion = document.createElement('option');
    opcion.value = tabla;
    opcion.textContent = tabla;
    selectTabla.appendChild(opcion);
  });

  const selectAccion = document.getElementById('bitacoraFiltroAccion');
  acciones.forEach((accion) => {
    const opcion = document.createElement('option');
    opcion.value = accion;
    opcion.textContent = etiquetaAccionBitacora(accion);
    selectAccion.appendChild(opcion);
  });

  bitacoraFiltrosCargados = true;
}

function leerFiltrosBitacora() {
  const form = document.getElementById('formFiltrosBitacora');
  const datos = leerFormulario(form);
  const parametros = new URLSearchParams();
  if (datos.tabla) parametros.set('tabla', datos.tabla);
  if (datos.accion) parametros.set('accion', datos.accion);
  if (datos.desde) parametros.set('desde', datos.desde);
  if (datos.hasta) parametros.set('hasta', datos.hasta);
  return parametros;
}

async function buscarBitacora(pagina) {
  bitacoraPaginaActual = pagina;
  const parametros = leerFiltrosBitacora();
  parametros.set('pagina', String(pagina));

  const resultado = await peticion(`/api/admin/bitacora?${parametros.toString()}`);
  const tbody = document.querySelector('#tablaBitacora tbody');
  tbody.innerHTML = resultado.filas.length
    ? resultado.filas.map((fila) => `
        <tr>
          <td>${formatoFechaLegible(fila.Fecha)}</td>
          <td>${escaparTexto(fila.Tabla)}</td>
          <td><span class="etiqueta etiqueta--${aClaseAccionBitacora(fila.Accion)}">${escaparTexto(etiquetaAccionBitacora(fila.Accion))}</span></td>
          <td>#${escaparTexto(fila.RegistroID)}</td>
          <td>${escaparTexto(fila.ModificadoPor) || '<em>—</em>'}</td>
          <td>${escaparTexto(fila.Detalle) || ''}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="6">No hay nada que coincida con esos filtros.</td></tr>';

  document.getElementById('bitacoraPaginaTexto').textContent = `Página ${resultado.pagina} de ${resultado.totalPaginas} (${resultado.total} en total)`;
  document.getElementById('btnBitacoraAnterior').disabled = resultado.pagina <= 1;
  document.getElementById('btnBitacoraSiguiente').disabled = resultado.pagina >= resultado.totalPaginas;
}

async function cargarBitacoraAdmin() {
  await cargarFiltrosBitacora();
  await buscarBitacora(1);
}

function inicializarBitacoraAdmin() {
  document.getElementById('formFiltrosBitacora').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    try {
      await buscarBitacora(1);
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  });

  document.getElementById('btnLimpiarFiltrosBitacora').addEventListener('click', async () => {
    document.getElementById('formFiltrosBitacora').reset();
    try {
      await buscarBitacora(1);
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  });

  document.getElementById('btnBitacoraAnterior').addEventListener('click', async () => {
    if (bitacoraPaginaActual <= 1) return;
    try {
      await buscarBitacora(bitacoraPaginaActual - 1);
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  });

  document.getElementById('btnBitacoraSiguiente').addEventListener('click', async () => {
    try {
      await buscarBitacora(bitacoraPaginaActual + 1);
    } catch (error) {
      mostrarToast(error.message, 'error');
    }
  });
}

// ---------- H3: cambiar mi clave (vista Seguridad) ----------

let cumpleRequisitosClaveAdmin = () => true;

function inicializarSeguridadAdmin() {
  cumpleRequisitosClaveAdmin = montarRequisitosClave(
    document.getElementById('adminClaveNueva'),
    document.getElementById('adminClaveRequisitos'),
    document.getElementById('adminClaveConfirmar'),
    document.getElementById('adminClaveCoincide')
  );

  document.getElementById('formCambiarClaveAdmin').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const form = evento.target;
    limpiarErrores(form);

    if (!cumpleRequisitosClaveAdmin()) {
      mostrarToast('Revisa que tu clave nueva cumpla todos los requisitos y que las dos coincidan.', 'error');
      return;
    }

    const datos = leerFormulario(form);
    delete datos.claveConfirmar;

    const boton = form.querySelector('button[type="submit"]');
    boton.disabled = true;

    try {
      const resultado = await peticion('/api/admin/auth/clave', {
        method: 'PUT',
        body: JSON.stringify(datos),
      });
      mostrarToast(resultado.mensaje || 'Tu clave fue actualizada.');
      form.reset();
      document.getElementById('adminClaveCoincide').textContent = '';
      document.getElementById('adminClaveCoincide').className = 'campo__coincide';
    } catch (error) {
      if (!error.sesionVencida) {
        mostrarErroresCampos(form, error.campos);
        if (!error.campos) mostrarToast(error.message, 'error');
      }
    } finally {
      boton.disabled = false;
    }
  });
}

// ================= arranque =================

document.addEventListener('DOMContentLoaded', () => {
  inicializarNavegacionPanel();
  inicializarBotonesFormulario();
  inicializarDetalleFilaMovil();
  inicializarSeguridadAdmin();
  inicializarBiometriaAdmin();
  inicializarTotpAdmin();
  inicializarBitacoraAdmin();

  if (localStorage.getItem(TOKEN_KEY)) {
    mostrarPanel();
  } else {
    volverAlLogin();
  }
});
