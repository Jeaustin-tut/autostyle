/* ==========================================================
   AutoStyle Detailing - capa de interfaz (frontend)
   Funciona como una APLICACION de pantallas: solo una pantalla
   esta visible a la vez (ver mostrarPantalla). Aqui NO hay reglas
   de negocio: solo pedimos datos a la API con fetch() y los
   pintamos. Las reglas (que es un telefono valido, cuales
   servicios se muestran, etc.) viven en el backend, en
   src/services/.
   ========================================================== */

// AUTOSTYLE_BACKEND_URL viene de config.js (cargalo ANTES de este archivo
// en el <script> del HTML). En la web es '' (rutas relativas /api/...);
// en la app de Android empacada con Capacitor es la URL completa del
// backend en la nube.
const API_BASE = (window.AUTOSTYLE_BACKEND_URL || '') + '/api';

// Mismas llaves de localStorage que usa public/admin/scripts.js: asi,
// un token guardado aqui (al iniciar sesion como dueño) ya lo reconoce
// el panel directamente, sin tener que volver a escribir la clave.
const TOKEN_KEY = 'autostyle_admin_token';
const USUARIO_KEY = 'autostyle_admin_usuario';

// H#21: llaves PROPIAS para la sesion de cliente (nada que ver con las de
// arriba, que son del dueño). Asi un cliente logueado y un dueño logueado
// en el mismo navegador no se pisan entre si.
const CLIENTE_TOKEN_KEY = 'autostyle_cliente_token';
const CLIENTE_KEY = 'autostyle_cliente_datos';

let serviciosCache = [];
let galeriaCache = []; // la ultima lista de fotos cargada, para abrir el detalle sin pedirla otra vez

// H#21, H#22, H#23: estado de la cuenta de cliente, sus vehiculos y el
// carrito de la cotizacion que esta armando en este momento.
let clienteSesion = null; // null = nadie logueado (invitado); si no, { ClienteID, Nombre, Telefono, Email }
let misVehiculosCache = [];
let carrito = []; // [{ tempId, vehiculoId? , vehiculoNuevo?, etiqueta, servicios:[{ServicioID,Nombre,Precio}] }]
let ultimoCodigoGenerado = '';

// Que pantallas necesitan cargar/refrescar datos cada vez que se entra a
// ellas (ver el final de mostrarPantalla). Los nombres de funcion estan
// declarados mas abajo en el archivo, pero como son "function" normales
// (no const/arrow) ya existen desde el inicio por el hoisting de JS.
const CARGADORES_PANTALLA = {
  cuenta: actualizarUICuenta,
  vehiculos: () => {
    cargarMisVehiculos();
    cascadaVehiculoCuenta.preparar();
  },
  cotizador: prepararCotizador,
  seguimiento: prepararSeguimiento,
  recuperar: reiniciarPantallaRecuperar,
};

// H3: contexto de la clave vencida mientras se llena #pantalla-clave-vencida.
// 'admin' -> PUT /api/admin/auth/clave-vencida, 'cliente' -> PUT
// /api/clientes/auth/clave-vencida. Se guarda en memoria nada mas (no
// localStorage): si la persona recarga la pagina a medio camino, tiene
// que volver a iniciar sesion, lo cual esta bien para algo tan corto.
let claveVencidaContexto = null; // { tipo: 'admin'|'cliente', tokenTemporal }

// H#4: contexto del MFA mientras se llena #pantalla-mfa. Se llega aqui
// desde un login correcto (dueño o cliente) O desde un cambio de clave
// vencida exitoso, porque las dos cosas ahora piden el codigo de 6
// digitos antes de entregar la sesion real. Igual que claveVencidaContexto,
// solo vive en memoria (nada de localStorage): si se recarga la pagina
// a medio camino, hay que volver a iniciar sesion.
let mfaContexto = null; // { tipo: 'admin'|'cliente', mfaToken }

// HU5: igual de idea que mfaContexto, pero para #pantalla-totp (cuando
// la cuenta activo Google Authenticator: el backend manda totpRequerido
// + totpToken en vez de mfaRequerido + mfaToken). Nunca estan los dos
// contextos activos a la vez, porque el backend solo pide uno de los dos.
let totpContexto = null; // { tipo: 'admin'|'cliente', totpToken }

/* ==========================================================
   HU1/H2/H3: requisitos de clave en vivo (checklist), igual
   que las reglas de src/services/politicaClave.js en el backend.
   Esto es SOLO para que la persona vea en vivo que le falta
   mientras escribe (como la foto de referencia); la regla real y
   definitiva siempre la aplica el backend, nunca esto.
   ========================================================== */
const REQUISITOS_CLAVE = [
  { id: 'longitud', etiqueta: 'Al menos 14 caracteres', prueba: (c) => c.length >= 14 },
  { id: 'mayuscula', etiqueta: 'Una letra mayúscula (A-Z)', prueba: (c) => /[A-Z]/.test(c) },
  { id: 'minuscula', etiqueta: 'Una letra minúscula (a-z)', prueba: (c) => /[a-z]/.test(c) },
  { id: 'numero', etiqueta: 'Un número (0-9)', prueba: (c) => /[0-9]/.test(c) },
  { id: 'simbolo', etiqueta: 'Un símbolo (ej: ! @ # $ %)', prueba: (c) => /[^A-Za-z0-9]/.test(c) },
];

// Pinta el checklist dentro de "listaEl" (un <ul>) y lo mantiene
// actualizado mientras la persona escribe en "inputEl". Si se le pasan
// "confirmarEl" + "coincideEl", tambien avisa si las dos claves
// escritas coinciden o no. Devuelve una funcion "cumpleTodo()" que el
// formulario puede llamar antes de mandar el submit, solo para no
// hacer la llamada a la API si claramente falta algo (el backend
// vuelve a revisar todo de nuevo, esto es solo para mejor experiencia).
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

document.addEventListener('DOMContentLoaded', () => {
  // H#4: si esta cuenta (dueño o cliente) activo el desbloqueo con
  // huella la vez anterior Y seguimos en la app empacada de Android,
  // no saltamos derecho al panel/clave: primero se ofrece la huella
  // (ver #pantalla-desbloqueo mas abajo). Si no aplica ninguna de las
  // dos, el comportamiento es EXACTAMENTE el de antes.
  const ofrecerDesbloqueoAdmin = debeOfrecerDesbloqueo('admin');

  // H#13: si ya hay una sesion de dueño guardada (inicio de sesion
  // anterior) y no toca ofrecer huella, no tiene sentido mostrar el
  // login otra vez: directo al panel. Esto corta el resto de la carga
  // de la pagina publica.
  if (localStorage.getItem(TOKEN_KEY) && !ofrecerDesbloqueoAdmin) {
    // Ruta absoluta y con el archivo explicito: en el navegador normal
    // 'admin/' tambien funciona porque el servidor devuelve index.html
    // solo con la carpeta, pero el WebView empacado (Capacitor) a veces
    // no resuelve ese "indice de carpeta" y se queda a medias (CSS/JS
    // sin cargar). Con la ruta completa funciona igual en los dos.
    window.location.href = '/admin/index.html';
    return;
  }

  document.getElementById('anio').textContent = new Date().getFullYear();

  inicializarMenuHamburguesa();
  inicializarNavegacion();
  inicializarFormulario();
  inicializarLoginPublico();

  // H#21, H#22, H#23: cuenta de cliente, mis vehiculos, cotizador carrito
  // y seguimiento de pedidos.
  restaurarSesionCliente();
  inicializarCuenta();
  inicializarVehiculos();
  inicializarCotizador();
  inicializarSeguimiento();
  actualizarUICuenta();

  // H3: recuperar clave por correo, clave vencida y cambiar mi clave.
  inicializarRecuperacion();
  inicializarClaveVencida();
  inicializarMfa();
  inicializarTotp();
  inicializarCambiarClaveCliente();
  inicializarTotpCliente();

  // H#4: desbloqueo rapido con huella.
  inicializarDesbloqueoRapido();

  cargarMenu();
  cargarServicios();
  cargarGaleria();
  cargarResenas();

  // Puerta de entrada: todo el mundo ve primero el login (H#13), sin
  // importar que pantalla pedia la URL. mostrarPantalla('login') no es
  // necesario llamarla porque esa es la pantalla que ya viene activa
  // en el HTML (y asi no hay ni un parpadeo de otra pantalla primero) -
  // EXCEPTO si toca ofrecer el desbloqueo con huella (dueño o cliente),
  // en cuyo caso #pantalla-desbloqueo reemplaza a esa pantalla inicial.
  if (ofrecerDesbloqueoAdmin) {
    desbloqueoContexto = { tipo: 'admin' };
    mostrarPantalla('desbloqueo', { empujarHistorial: false });
  } else if (debeOfrecerDesbloqueo('cliente')) {
    desbloqueoContexto = { tipo: 'cliente' };
    mostrarPantalla('desbloqueo', { empujarHistorial: false });
  }

  window.addEventListener('popstate', (evento) => {
    const nombre = (evento.state && evento.state.pantalla) || nombrePantallaDesdeHash();
    mostrarPantalla(nombre, { empujarHistorial: false });
  });
});

/* ==========================================================
   NAVEGACION ENTRE PANTALLAS
   Esta es la parte que convierte la pagina en "aplicacion": en
   vez de hacer scroll a una seccion, escondemos la pantalla
   actual y mostramos la pedida. Cualquier boton con el atributo
   data-ir="nombre" dispara el cambio (ver inicializarNavegacion).
   ========================================================== */

function mostrarPantalla(nombre, opciones = {}) {
  const { empujarHistorial = true } = opciones;
  const destino = document.getElementById(`pantalla-${nombre}`);
  if (!destino) return;

  document.querySelectorAll('.pantalla').forEach((pantalla) => {
    pantalla.classList.remove('pantalla--activa');
  });
  destino.classList.add('pantalla--activa');
  destino.scrollTop = 0;

  // mientras se ve el login se esconde el header/barra inferior/whatsapp
  // (ver la regla body.modo-login en style.css)
  document.body.classList.toggle('modo-login', nombre === 'login' || nombre === 'desbloqueo');

  document.querySelectorAll('.nav__enlace, .tab-inferior__item').forEach((enlace) => {
    enlace.classList.toggle('activo', enlace.dataset.ir === nombre);
  });

  // si el menu de hamburguesa estaba abierto, se cierra al navegar
  document.getElementById('nav').classList.remove('activo');
  document.getElementById('navToggle').setAttribute('aria-expanded', 'false');

  // H#21, H#22, H#23: algunas pantallas necesitan datos frescos cada vez
  // que se entra a ellas (mis vehiculos, el cotizador, el seguimiento...).
  if (CARGADORES_PANTALLA[nombre]) {
    CARGADORES_PANTALLA[nombre]();
  }

  if (empujarHistorial) {
    history.pushState({ pantalla: nombre }, '', `#${nombre}`);
  }
}

function nombrePantallaDesdeHash() {
  const nombre = location.hash.replace('#', '');
  // "login" nunca es un destino valido para esta funcion: se usa para
  // decidir A DONDE IR DESPUES del login (ver manejarLoginPublico y
  // btnContinuarCliente), asi que si el hash quedo en "#login" tratamos
  // como si no hubiera hash, para no quedar dando vueltas en el login.
  if (nombre === 'login') return 'inicio';
  return document.getElementById(`pantalla-${nombre}`) ? nombre : 'inicio';
}

/* ==========================================================
   H#13: LOGIN UNICO (dueño -> panel, cualquier otro -> cliente)
   ========================================================== */

function inicializarLoginPublico() {
  document.getElementById('formLoginPublico').addEventListener('submit', manejarLoginPublico);

  // "Continuar como cliente": ni siquiera llama a la API, entra directo.
  document.getElementById('btnContinuarCliente').addEventListener('click', () => {
    mostrarPantalla(nombrePantallaDesdeHash());
  });
}

function mostrarAvisoLoginPublico(mensaje) {
  const el = document.getElementById('errorLoginPublico');
  if (el) el.textContent = mensaje || '';
}

async function manejarLoginPublico(evento) {
  evento.preventDefault();

  mostrarAvisoLoginPublico('');
  const correo = document.getElementById('loginCorreoPublico').value.trim();
  const clave = document.getElementById('loginClavePublico').value;
  const boton = evento.target.querySelector('button[type="submit"]');

  // Si no escribio nada, ni vale la pena llamar a la API: directo como cliente.
  if (!correo && !clave) {
    mostrarPantalla(nombrePantallaDesdeHash());
    return;
  }

  boton.disabled = true;
  boton.textContent = 'Entrando...';

  try {
    const respuesta = await fetch(`${API_BASE}/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo, clave }),
    });

    if (respuesta.ok) {
      const datos = await respuesta.json();

      // H2: la clave del dueño ya vencio. No hay sesion todavia, solo
      // un token temporal: hay que ponerle una clave nueva primero.
      if (datos.claveVencida) {
        claveVencidaContexto = { tipo: 'admin', tokenTemporal: datos.tokenTemporal };
        mostrarPantalla('clave-vencida');
        return;
      }

      // HU5: si esta cuenta de dueño activo Google Authenticator, el
      // segundo factor es el codigo de la app (pantalla-totp) en vez
      // del codigo por correo de abajo.
      if (datos.totpRequerido) {
        totpContexto = { tipo: 'admin', totpToken: datos.totpToken };
        mostrarPantalla('totp');
        return;
      }

      // H#4: correo+clave de admin correctos, pero ya no se entrega la
      // sesion directo aqui: siempre hay que confirmar el codigo de 6
      // digitos que se acaba de mandar al correo.
      if (datos.mfaRequerido) {
        mfaContexto = { tipo: 'admin', mfaToken: datos.mfaToken };
        mostrarPantalla('mfa');
        return;
      }

      // Por si alguna vez el backend vuelve a entregar sesion directa
      // (no deberia pasar con el MFA obligatorio, pero asi no se rompe
      // el login si eso cambiara): guarda la sesion y entra al panel.
      if (datos.token) {
        localStorage.setItem(TOKEN_KEY, datos.token);
        localStorage.setItem(USUARIO_KEY, JSON.stringify(datos.usuario));
        window.location.href = '/admin/index.html';
        return;
      }
    }

    // H3: si la cuenta de dueño esta bloqueada por intentos fallidos,
    // SI hay que avisarlo (si no, parece que el correo esta mal y la
    // persona sigue intentando claves sin saber que esta bloqueada).
    if (respuesta.status === 423) {
      const cuerpo = await respuesta.json().catch(() => ({}));
      mostrarAvisoLoginPublico(Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje);
      return;
    }

    // El correo/clave no coinciden con ninguna cuenta del panel: a
    // esta altura la persona SI escribio algo (el atajo de "los dos
    // campos vacios" ya se resolvio arriba, antes del fetch), asi que
    // esto es un intento de login real que fallo - hay que avisarlo y
    // quedarse en el login, no seguir como si nada hacia el sitio
    // publico (eso solo pasaba con la version anterior, que mezclaba
    // "no es admin" con "no escribio nada").
    mostrarAvisoLoginPublico('Correo o clave incorrectos.');
  } catch (error) {
    // Si ni siquiera se pudo hablar con el servidor, tambien dejamos
    // pasar como cliente: el sitio publico no depende de este login.
    console.error(error);
    mostrarPantalla(nombrePantallaDesdeHash());
  } finally {
    boton.disabled = false;
    boton.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Entrar';
  }
}

// Un solo listener para TODOS los botones que navegan (data-ir).
// Si ademas traen data-servicio (el boton "Cotizar" de una tarjeta),
// dejamos ese servicio ya elegido en el formulario (H#5).
function inicializarNavegacion() {
  document.addEventListener('click', (evento) => {
    const boton = evento.target.closest('[data-ir]');
    if (!boton) return;

    if (boton.dataset.servicio) {
      const select = document.getElementById('campoServicio');
      if (select) select.value = boton.dataset.servicio;
    }

    mostrarPantalla(boton.dataset.ir);
  });
}

/* ---------- H#14: menu armado desde la base de datos (tabla Secciones) ---------- */
// El dueño edita el orden y que secciones se ven desde el panel de
// administracion (/admin); esta funcion solo pinta lo que la API
// devuelva. Si la API no responde, se queda el menu fijo que ya
// esta en el HTML como respaldo (ver el comentario en index.html).
const ICONOS_SECCION = {
  inicio: 'fa-house',
  servicios: 'fa-soap',
  galeria: 'fa-images',
  resenas: 'fa-star',
  nosotros: 'fa-circle-info',
  contacto: 'fa-envelope',
};

async function cargarMenu() {
  try {
    const respuesta = await fetch(`${API_BASE}/secciones`);
    if (!respuesta.ok) throw new Error('No se pudo cargar el menu');
    const secciones = await respuesta.json();
    if (!secciones.length) return;

    document.getElementById('navLista').innerHTML = secciones
      .map((seccion) => {
        const icono = ICONOS_SECCION[seccion.Slug] || 'fa-circle';
        return `<li><button type="button" class="nav__enlace" data-ir="${seccion.Slug}"><span class="nav__icono"><i class="fa-solid ${icono}"></i></span><span class="nav__texto">${escaparTexto(seccion.Nombre)}</span></button></li>`;
      })
      .join('');

    // El menu se acaba de reconstruir: hay que volver a marcar cual
    // pantalla esta activa en este momento (el "escucha-clics" de
    // inicializarNavegacion sigue funcionando porque es un solo
    // listener en document, no en cada boton).
    const pantallaActiva = document.querySelector('.pantalla--activa');
    if (pantallaActiva) {
      const nombreActivo = pantallaActiva.id.replace('pantalla-', '');
      document.querySelectorAll('.nav__enlace').forEach((enlace) => {
        enlace.classList.toggle('activo', enlace.dataset.ir === nombreActivo);
      });
    }
  } catch (error) {
    console.error(error); // se queda el menu de respaldo que ya esta en el HTML
  }
}

function inicializarMenuHamburguesa() {
  const boton = document.getElementById('navToggle');
  const nav = document.getElementById('nav');

  boton.addEventListener('click', () => {
    const abierto = nav.classList.toggle('activo');
    boton.setAttribute('aria-expanded', String(abierto));
  });
}

/* ---------- H#1: lista de servicios ---------- */

async function cargarServicios() {
  const contenedor = document.getElementById('serviciosLista');
  try {
    const respuesta = await fetch(`${API_BASE}/servicios`);
    if (!respuesta.ok) throw new Error('No se pudo cargar los servicios');
    serviciosCache = await respuesta.json();

    contenedor.innerHTML = serviciosCache.length
      ? serviciosCache.map(tarjetaServicio).join('')
      : '<p class="estado-vacio">Pronto vamos a publicar nuestros servicios.</p>';

    llenarSelectServicios(serviciosCache);
    llenarFiltroGaleria(serviciosCache);
  } catch (error) {
    contenedor.innerHTML = '<p class="estado-error">No pudimos cargar los servicios en este momento. Recarga la página en unos segundos y vuelve a intentar.</p>';
    console.error(error);
  }
}

// Un icono "adivinado" a partir del nombre del servicio, solo para que
// cada tarjeta se vea mas like una app (no es una regla de negocio).
function iconoParaServicio(nombre) {
  const texto = (nombre || '').toLowerCase();
  if (texto.includes('cerámic') || texto.includes('ceramic')) return 'fa-shield-halved';
  if (texto.includes('motor')) return 'fa-oil-can';
  if (texto.includes('encerado') || texto.includes('pulid')) return 'fa-wand-magic-sparkles';
  if (texto.includes('interior')) return 'fa-car-side';
  if (texto.includes('faro')) return 'fa-lightbulb';
  if (texto.includes('lavado')) return 'fa-droplet';
  return 'fa-soap';
}

function tarjetaServicio(servicio) {
  // data-ir="contacto" + data-servicio="X" hace que el boton "Cotizar"
  // lleve directo a la pantalla de contacto con el servicio ya elegido.
  return `
    <article class="servicio-card">
      <span class="servicio-card__icono"><i class="fa-solid ${iconoParaServicio(servicio.Nombre)}"></i></span>
      <div class="servicio-card__cuerpo">
        <h3>${escaparTexto(servicio.Nombre)}</h3>
        <p>${escaparTexto(servicio.Descripcion || '')}</p>
        <span class="servicio-card__precio">₡${Number(servicio.Precio).toLocaleString('es-CR')}</span>
        <span class="servicio-card__duracion"><i class="fa-regular fa-clock"></i> ${servicio.DuracionMinutos} min aprox.</span>
        <button type="button" class="btn btn--secundario btn--ancho" data-ir="contacto" data-servicio="${servicio.ServicioID}"><i class="fa-solid fa-comment-dollar"></i> Cotizar</button>
      </div>
    </article>
  `;
}

function llenarSelectServicios(servicios) {
  const select = document.getElementById('campoServicio');
  const actual = select.value;
  select.innerHTML =
    '<option value="">Selecciona un servicio (opcional)</option>' +
    servicios.map((s) => `<option value="${s.ServicioID}">${escaparTexto(s.Nombre)}</option>`).join('');
  select.value = actual;
}

/* ---------- H#2: galeria con filtro + pantalla de detalle ---------- */

function llenarFiltroGaleria(servicios) {
  const select = document.getElementById('galeriaFiltro');
  select.innerHTML =
    '<option value="">Todos</option>' +
    servicios.map((s) => `<option value="${s.ServicioID}">${escaparTexto(s.Nombre)}</option>`).join('');
  select.addEventListener('change', () => cargarGaleria(select.value));
}

async function cargarGaleria(servicioId) {
  const contenedor = document.getElementById('galeriaGrid');
  contenedor.innerHTML = '<p class="estado-carga">Cargando galería...</p>';
  try {
    const url = servicioId ? `${API_BASE}/galeria?servicioId=${encodeURIComponent(servicioId)}` : `${API_BASE}/galeria`;
    const respuesta = await fetch(url);
    if (!respuesta.ok) throw new Error('No se pudo cargar la galería');
    galeriaCache = await respuesta.json();

    if (galeriaCache.length === 0) {
      contenedor.innerHTML = '<p class="estado-vacio">Todavía no hay fotos para este servicio.</p>';
      return;
    }

    contenedor.innerHTML = galeriaCache.map(tarjetaGaleria).join('');
    contenedor.querySelectorAll('.galeria-item').forEach((item, indice) => {
      item.addEventListener('click', () => abrirDetalleGaleria(galeriaCache[indice]));
    });
  } catch (error) {
    contenedor.innerHTML = '<p class="estado-error">No pudimos cargar la galería en este momento. Recarga la página en unos segundos.</p>';
    console.error(error);
  }
}

function tarjetaGaleria(foto) {
  return `
    <button type="button" class="galeria-item">
      <img src="${foto.ImagenDespuesURL || foto.ImagenAntesURL || ''}" alt="${escaparTexto(foto.Titulo)}" loading="lazy" />
      <div class="galeria-item__info">
        <h4>${escaparTexto(foto.Titulo)}</h4>
        <span>${escaparTexto(foto.NombreServicio)}</span>
      </div>
    </button>
  `;
}

// Al tocar una foto se abre su PROPIA pantalla (no un modal encima),
// para mantener el patron "un boton te lleva a la siguiente pantalla".
function abrirDetalleGaleria(foto) {
  document.getElementById('detalleTitulo').textContent = foto.Titulo;
  document.getElementById('detalleDescripcion').textContent = foto.Descripcion || '';
  document.getElementById('detalleAntes').src = foto.ImagenAntesURL || '';
  document.getElementById('detalleDespues').src = foto.ImagenDespuesURL || '';
  mostrarPantalla('galeria-detalle');
}

/* ---------- H#12: reseñas ---------- */

async function cargarResenas() {
  const contenedor = document.getElementById('resenasLista');
  const promedioEl = document.getElementById('resenasPromedio');
  try {
    const respuesta = await fetch(`${API_BASE}/resenas`);
    if (!respuesta.ok) throw new Error('No se pudo cargar las reseñas');
    const datos = await respuesta.json();

    promedioEl.textContent = datos.total > 0
      ? `★ ${datos.promedio} de 5 (${datos.total} reseñas)`
      : 'Todavía no tenemos reseñas publicadas.';

    contenedor.innerHTML = datos.resenas.length
      ? datos.resenas.map(tarjetaResena).join('')
      : '<p class="estado-vacio">Pronto vas a ver aquí las opiniones de nuestros clientes. ¡Tu opinión también será bienvenida!</p>';
  } catch (error) {
    contenedor.innerHTML = '<p class="estado-error">No pudimos cargar las reseñas en este momento. Recarga la página en unos segundos.</p>';
    console.error(error);
  }
}

function tarjetaResena(resena) {
  const estrellas = '★'.repeat(resena.Calificacion) + '☆'.repeat(5 - resena.Calificacion);
  return `
    <article class="resena-card">
      <div class="resena-card__estrellas">${estrellas}</div>
      <p>${escaparTexto(resena.Comentario || '')}</p>
      <div class="resena-card__nombre">${escaparTexto(resena.NombreCliente)}</div>
    </article>
  `;
}

/* ---------- H#4, H#5, H#6, H#11: formulario de contacto ---------- */

function inicializarFormulario() {
  const formulario = document.getElementById('formCotizacion');
  formulario.addEventListener('submit', manejarEnvioFormulario);

  // este boton no usa data-ir porque antes de volver a "contacto"
  // necesita limpiar el formulario para la siguiente solicitud.
  document.getElementById('confirmacionVolver').addEventListener('click', () => {
    formulario.reset();
    limpiarErrores();
    mostrarPantalla('contacto');
  });
}

async function manejarEnvioFormulario(evento) {
  evento.preventDefault();
  limpiarErrores();

  const datos = {
    nombre: document.getElementById('campoNombre').value.trim(),
    telefono: document.getElementById('campoTelefono').value.trim(),
    servicioInteres: document.getElementById('campoServicio').value || null,
    mensaje: document.getElementById('campoMensaje').value.trim(),
  };

  // Validacion en el navegador (avisa rapido, H#11). El backend
  // vuelve a validar todo esto antes de guardar, por seguridad.
  const erroresLocales = validarFormulario(datos);
  if (Object.keys(erroresLocales).length > 0) {
    mostrarErrores(erroresLocales);
    return;
  }

  const boton = evento.target.querySelector('button[type="submit"]');
  boton.disabled = true;
  boton.textContent = 'Enviando...';

  try {
    const respuesta = await fetch(`${API_BASE}/cotizaciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
    });

    const cuerpo = await respuesta.json();

    if (respuesta.status === 400) {
      mostrarErrores(cuerpo.campos || {});
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo enviar la solicitud');

    document.getElementById('confirmacionNombre').textContent = datos.nombre;
    document.getElementById('confirmacionId').textContent = cuerpo.CotizacionID;
    mostrarPantalla('confirmacion');
  } catch (error) {
    document.getElementById('errorGeneral').textContent = 'No pudimos enviar tu solicitud por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
    boton.textContent = 'Enviar solicitud';
  }
}

function validarFormulario({ nombre, telefono }) {
  const errores = {};
  if (!nombre) errores.nombre = 'El nombre es obligatorio.';

  const soloDigitos = telefono.replace(/\D/g, '');
  if (!telefono) errores.telefono = 'El teléfono es obligatorio.';
  else if (soloDigitos.length !== 8) errores.telefono = 'El teléfono debe tener 8 dígitos.';

  return errores;
}

function mostrarErrores(errores) {
  Object.entries(errores).forEach(([campo, mensaje]) => {
    const span = document.getElementById(`error${capitalizar(campo)}`);
    const input = document.getElementById(`campo${capitalizar(campo)}`);
    if (span) span.textContent = mensaje;
    if (input) input.classList.add('campo--error');
  });
}

function limpiarErrores() {
  document.querySelectorAll('.campo__error').forEach((span) => (span.textContent = ''));
  document.querySelectorAll('.campo--error').forEach((input) => input.classList.remove('campo--error'));
}

/* ---------- utilidades ---------- */

function capitalizar(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function escaparTexto(texto) {
  const div = document.createElement('div');
  div.textContent = texto ?? '';
  return div.innerHTML;
}

/* ==========================================================
   H#21: CUENTA DE CLIENTE (registro/login propios, separados
   del login del dueño que ya existe arriba).
   ========================================================== */

function obtenerTokenCliente() {
  return localStorage.getItem(CLIENTE_TOKEN_KEY);
}

function restaurarSesionCliente() {
  const datos = localStorage.getItem(CLIENTE_KEY);
  clienteSesion = datos ? JSON.parse(datos) : null;
}

function guardarSesionCliente(token, cliente) {
  localStorage.setItem(CLIENTE_TOKEN_KEY, token);
  localStorage.setItem(CLIENTE_KEY, JSON.stringify(cliente));
  clienteSesion = cliente;
  misVehiculosCache = []; // se vuelve a pedir la proxima vez que se necesite
  actualizarUICuenta();
}

function cerrarSesionCliente() {
  localStorage.removeItem(CLIENTE_TOKEN_KEY);
  localStorage.removeItem(CLIENTE_KEY);
  localStorage.removeItem(CLIENTE_BIOMETRIA_KEY); // H#4: sin sesion no tiene sentido ofrecer desbloqueo
  clienteSesion = null;
  misVehiculosCache = [];
  actualizarUICuenta();
  mostrarPantalla('inicio');
}

// Pinta la pantalla "Mi cuenta" segun haya o no sesion. Tambien sirve
// como "cargador" de esa pantalla (no pide nada a la API, solo pinta).
function actualizarUICuenta() {
  const anonima = document.getElementById('cuentaAnonima');
  const logueada = document.getElementById('cuentaLogueada');
  if (!anonima || !logueada) return;

  if (clienteSesion) {
    anonima.classList.add('oculto');
    logueada.classList.remove('oculto');
    document.getElementById('cuentaNombreCliente').textContent = clienteSesion.Nombre || '';
    document.getElementById('cuentaCorreoCliente').textContent = clienteSesion.Email || '';
    actualizarFilaBiometriaCliente();
    actualizarFilaTotpCliente();
  } else {
    anonima.classList.remove('oculto');
    logueada.classList.add('oculto');
  }
}

function inicializarCuenta() {
  document.querySelectorAll('.cuenta__tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.cuenta__tab').forEach((t) => t.classList.remove('cuenta__tab--activa'));
      tab.classList.add('cuenta__tab--activa');
      const esLogin = tab.dataset.tabCuenta === 'login';
      document.getElementById('formLoginCliente').classList.toggle('oculto', !esLogin);
      document.getElementById('formRegistroCliente').classList.toggle('oculto', esLogin);
    });
  });

  document.getElementById('formLoginCliente').addEventListener('submit', manejarLoginCliente);
  document.getElementById('formRegistroCliente').addEventListener('submit', manejarRegistroCliente);
  document.getElementById('btnCerrarSesionCliente').addEventListener('click', cerrarSesionCliente);
  inicializarBiometriaCliente();

  // HU1: checklist en vivo para la clave del registro.
  cumpleRequisitosRegistro = montarRequisitosClave(
    document.getElementById('registroClave'),
    document.getElementById('registroClaveRequisitos'),
    document.getElementById('registroClaveConfirmar'),
    document.getElementById('registroClaveCoincide')
  );
}

// Se llena dentro de inicializarCuenta() (el checklist se monta ahi).
let cumpleRequisitosRegistro = () => true;

async function manejarLoginCliente(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('errorLoginCliente');
  errorEl.textContent = '';

  const datos = {
    email: document.getElementById('loginClienteCorreo').value.trim(),
    clave: document.getElementById('loginClienteClave').value,
  };

  const boton = evento.target.querySelector('button[type="submit"]');
  boton.disabled = true;

  try {
    const respuesta = await fetch(`${API_BASE}/clientes/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
    });
    const cuerpo = await respuesta.json();

    if (respuesta.status === 400 || respuesta.status === 401 || respuesta.status === 423) {
      errorEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'Correo o clave incorrectos.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo iniciar sesion');

    // H2: la clave ya vencio, no entrego sesion normal todavia: hay que
    // ponerle una clave nueva primero (ver inicializarClaveVencida).
    if (cuerpo.claveVencida) {
      claveVencidaContexto = { tipo: 'cliente', tokenTemporal: cuerpo.tokenTemporal };
      evento.target.reset();
      mostrarPantalla('clave-vencida');
      return;
    }

    // HU5: si este cliente activo Google Authenticator, pide el codigo
    // de la app en vez del codigo por correo de abajo.
    if (cuerpo.totpRequerido) {
      totpContexto = { tipo: 'cliente', totpToken: cuerpo.totpToken };
      evento.target.reset();
      mostrarPantalla('totp');
      return;
    }

    // H#4: igual que el dueño, el cliente tampoco recibe la sesion
    // directo: hay que confirmar el codigo de 6 digitos del correo.
    if (cuerpo.mfaRequerido) {
      mfaContexto = { tipo: 'cliente', mfaToken: cuerpo.mfaToken };
      evento.target.reset();
      mostrarPantalla('mfa');
      return;
    }

    if (cuerpo.token) {
      guardarSesionCliente(cuerpo.token, cuerpo.cliente);
      evento.target.reset();
      mostrarPantalla('cuenta');
    }
  } catch (error) {
    errorEl.textContent = 'No pudimos iniciar sesión por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
    boton.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Entrar';
  }
}

async function manejarRegistroCliente(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('errorRegistroCliente');
  errorEl.textContent = '';

  // HU1: si claramente falta algo del checklist o las claves no
  // coinciden, ni llamamos a la API (el backend lo volveria a rechazar
  // igual, pero asi la persona lo ve al instante).
  if (!cumpleRequisitosRegistro()) {
    errorEl.textContent = 'Casi listo: revisa que tu clave cumpla los requisitos de la lista y que las dos claves sean iguales.';
    return;
  }

  const datos = {
    nombre: document.getElementById('registroNombre').value.trim(),
    email: document.getElementById('registroCorreo').value.trim(),
    telefono: document.getElementById('registroTelefono').value.trim(),
    clave: document.getElementById('registroClave').value,
  };

  const boton = evento.target.querySelector('button[type="submit"]');
  boton.disabled = true;

  try {
    const respuesta = await fetch(`${API_BASE}/clientes/auth/registro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
    });
    const cuerpo = await respuesta.json();

    if (respuesta.status === 400) {
      errorEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'Revisa los datos.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo crear la cuenta');

    guardarSesionCliente(cuerpo.token, cuerpo.cliente);
    evento.target.reset();
    mostrarPantalla('cuenta');
  } catch (error) {
    errorEl.textContent = 'No pudimos crear tu cuenta por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
    boton.innerHTML = '<i class="fa-solid fa-user-plus"></i> Crear cuenta';
  }
}

/* ==========================================================
   H3: recuperar clave por correo. Sirve para dueño y cliente a la
   vez (POST /api/recuperar/solicitar y /confirmar): la persona
   solo escribe su correo, el backend decide cual de las dos
   cuentas es. Dos pasos en la MISMA pantalla: primero el correo,
   despues el codigo + la clave nueva.
   ========================================================== */

let cumpleRequisitosRecuperar = () => true;
let correoRecuperarActual = '';

function reiniciarPantallaRecuperar() {
  document.getElementById('formRecuperarSolicitar').classList.remove('oculto');
  document.getElementById('formRecuperarConfirmar').classList.add('oculto');
  document.getElementById('recuperarPaso1').classList.add('recuperar__paso--activo');
  document.getElementById('recuperarPaso2').classList.remove('recuperar__paso--activo');
  document.getElementById('errorRecuperarSolicitar').textContent = '';
  document.getElementById('errorRecuperarConfirmar').textContent = '';
  document.getElementById('formRecuperarSolicitar').reset();
  document.getElementById('formRecuperarConfirmar').reset();
}

function inicializarRecuperacion() {
  document.getElementById('formRecuperarSolicitar').addEventListener('submit', manejarRecuperarSolicitar);
  document.getElementById('formRecuperarConfirmar').addEventListener('submit', manejarRecuperarConfirmar);
  document.getElementById('btnRecuperarReenviar').addEventListener('click', () => {
    reiniciarPantallaRecuperar();
  });

  cumpleRequisitosRecuperar = montarRequisitosClave(
    document.getElementById('recuperarClaveNueva'),
    document.getElementById('recuperarClaveRequisitos'),
    document.getElementById('recuperarClaveConfirmar'),
    document.getElementById('recuperarClaveCoincide')
  );
}

async function manejarRecuperarSolicitar(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('errorRecuperarSolicitar');
  errorEl.textContent = '';

  const correo = document.getElementById('recuperarCorreo').value.trim();
  const boton = evento.target.querySelector('button[type="submit"]');
  boton.disabled = true;

  try {
    const respuesta = await fetch(`${API_BASE}/recuperar/solicitar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo }),
    });
    const cuerpo = await respuesta.json();
    if (!respuesta.ok) {
      errorEl.textContent = cuerpo.mensaje || 'No se pudo enviar el código.';
      return;
    }

    // Pase lo que pase (exista o no el correo), el backend responde
    // igual a proposito (ver recuperacionService.solicitar): seguimos
    // al paso 2 siempre, asi nadie puede usar este formulario para
    // adivinar que correos estan registrados.
    correoRecuperarActual = correo;
    document.getElementById('recuperarAvisoCorreo').textContent = `Si ${correo} está registrado, te mandamos un código de 6 caracteres. Revisa tu correo (vence en 15 minutos).`;
    document.getElementById('formRecuperarSolicitar').classList.add('oculto');
    document.getElementById('formRecuperarConfirmar').classList.remove('oculto');
    document.getElementById('recuperarPaso1').classList.remove('recuperar__paso--activo');
    document.getElementById('recuperarPaso2').classList.add('recuperar__paso--activo');
  } catch (error) {
    errorEl.textContent = 'No pudimos enviar el código por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
    boton.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Enviar código';
  }
}

async function manejarRecuperarConfirmar(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('errorRecuperarConfirmar');
  errorEl.textContent = '';

  if (!cumpleRequisitosRecuperar()) {
    errorEl.textContent = 'Casi listo: revisa que tu clave cumpla los requisitos de la lista y que las dos claves sean iguales.';
    return;
  }

  const datos = {
    correo: correoRecuperarActual,
    codigo: document.getElementById('recuperarCodigo').value.trim(),
    claveNueva: document.getElementById('recuperarClaveNueva').value,
  };

  const boton = evento.target.querySelector('button[type="submit"]');
  boton.disabled = true;

  try {
    const respuesta = await fetch(`${API_BASE}/recuperar/confirmar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
    });
    const cuerpo = await respuesta.json();

    if (respuesta.status === 400) {
      errorEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'El código no es válido o ya venció.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo cambiar la clave');

    // Igual que el login: el tipo de cuenta decide a donde va (ver
    // recuperacionService.confirmar, que entrega { tipo, token, ... }).
    if (cuerpo.tipo === 'admin') {
      localStorage.setItem(TOKEN_KEY, cuerpo.token);
      localStorage.setItem(USUARIO_KEY, JSON.stringify(cuerpo.usuario));
      window.location.href = '/admin/index.html';
      return;
    }

    guardarSesionCliente(cuerpo.token, cuerpo.cliente);
    reiniciarPantallaRecuperar();
    mostrarPantalla('cuenta');
  } catch (error) {
    errorEl.textContent = 'No pudimos cambiar tu clave por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
    boton.innerHTML = '<i class="fa-solid fa-check"></i> Cambiar clave';
  }
}

/* ==========================================================
   H2: clave vencida. El login (dueño o cliente) no entrega
   sesion normal cuando la clave ya vencio, entrega un token
   temporal (claveVencidaContexto) que solo sirve para este form.
   ========================================================== */

let cumpleRequisitosClaveVencida = () => true;

function inicializarClaveVencida() {
  document.getElementById('formClaveVencida').addEventListener('submit', manejarClaveVencida);

  cumpleRequisitosClaveVencida = montarRequisitosClave(
    document.getElementById('claveVencidaNueva'),
    document.getElementById('claveVencidaRequisitos'),
    document.getElementById('claveVencidaConfirmar'),
    document.getElementById('claveVencidaCoincide')
  );
}

async function manejarClaveVencida(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('errorClaveVencida');
  errorEl.textContent = '';

  if (!claveVencidaContexto) {
    errorEl.textContent = 'Tu sesión temporal venció por seguridad. Vuelve a iniciar sesión, solo toma un momento.';
    return;
  }
  if (!cumpleRequisitosClaveVencida()) {
    errorEl.textContent = 'Casi listo: revisa que tu clave cumpla los requisitos de la lista y que las dos claves sean iguales.';
    return;
  }

  const claveNueva = document.getElementById('claveVencidaNueva').value;
  const esAdmin = claveVencidaContexto.tipo === 'admin';
  const ruta = esAdmin ? '/admin/auth/clave-vencida' : '/clientes/auth/clave-vencida';
  const boton = evento.target.querySelector('button[type="submit"]');
  boton.disabled = true;

  try {
    const respuesta = await fetch(`${API_BASE}${ruta}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tokenTemporal: claveVencidaContexto.tokenTemporal, claveNueva }),
    });
    const cuerpo = await respuesta.json();

    if (respuesta.status === 400 || respuesta.status === 401) {
      errorEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'No se pudo cambiar tu clave.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo cambiar la clave');

    const tipo = claveVencidaContexto.tipo;
    claveVencidaContexto = null;
    evento.target.reset();

    // HU5: igual, pero si esta cuenta activo Google Authenticator, el
    // segundo factor es el codigo de la app.
    if (cuerpo.totpRequerido) {
      totpContexto = { tipo, totpToken: cuerpo.totpToken };
      mostrarPantalla('totp');
      return;
    }

    // H#4: cambiar la clave vencida tampoco entrega sesion directo
    // ahora: ese primer login nunca paso por el MFA, asi que toca
    // confirmarlo aqui tambien (mismo codigo de 6 digitos al correo).
    if (cuerpo.mfaRequerido) {
      mfaContexto = { tipo, mfaToken: cuerpo.mfaToken };
      mostrarPantalla('mfa');
      return;
    }

    if (tipo === 'admin' && cuerpo.token) {
      localStorage.setItem(TOKEN_KEY, cuerpo.token);
      localStorage.setItem(USUARIO_KEY, JSON.stringify(cuerpo.usuario));
      window.location.href = '/admin/index.html';
      return;
    }

    if (cuerpo.token) {
      guardarSesionCliente(cuerpo.token, cuerpo.cliente);
      mostrarPantalla('cuenta');
    }
  } catch (error) {
    errorEl.textContent = 'No pudimos cambiar tu clave por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
    boton.innerHTML = '<i class="fa-solid fa-check"></i> Cambiar y continuar';
  }
}

/* ==========================================================
   H#4: MFA obligatorio. Se llega a #pantalla-mfa desde un login
   correcto (dueño o cliente) o desde un cambio de clave vencida
   exitoso (ver mfaContexto, que guarda a cual de los dos rutas le
   toca ir: admin o cliente). El codigo dura 2 minutos.
   ========================================================== */

function inicializarMfa() {
  document.getElementById('formMfa').addEventListener('submit', manejarMfa);
  document.getElementById('btnReenviarMfa').addEventListener('click', manejarReenviarMfa);
}

function rutaMfa(sufijo) {
  return mfaContexto.tipo === 'admin' ? `/admin/auth${sufijo}` : `/clientes/auth${sufijo}`;
}

// Al confirmar el MFA (dueño o cliente) ya se recibe la sesion real:
// mismo destino final que tenian antes el login y la clave vencida.
function terminarSesionTrasMfa(tipo, cuerpo) {
  if (tipo === 'admin') {
    localStorage.setItem(TOKEN_KEY, cuerpo.token);
    localStorage.setItem(USUARIO_KEY, JSON.stringify(cuerpo.usuario));
    window.location.href = '/admin/index.html';
    return;
  }
  guardarSesionCliente(cuerpo.token, cuerpo.cliente);
  mostrarPantalla('cuenta');
}

async function manejarMfa(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('errorMfa');
  errorEl.textContent = '';
  errorEl.classList.remove('campo__exito');

  if (!mfaContexto) {
    errorEl.textContent = 'Tu sesión temporal venció por seguridad. Vuelve a iniciar sesión, solo toma un momento.';
    return;
  }

  const codigo = document.getElementById('mfaCodigo').value.trim();
  if (codigo.length !== 6) {
    errorEl.textContent = 'Faltan algunos dígitos: escribe el código completo de 6 dígitos.';
    return;
  }

  const boton = evento.target.querySelector('button[type="submit"]');
  boton.disabled = true;

  try {
    const respuesta = await fetch(`${API_BASE}${rutaMfa('/mfa-confirmar')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mfaToken: mfaContexto.mfaToken, codigo }),
    });
    const cuerpo = await respuesta.json();

    if (respuesta.status === 400 || respuesta.status === 401) {
      errorEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'El código no es válido o ya venció.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo confirmar el código');

    const tipo = mfaContexto.tipo;
    mfaContexto = null;
    evento.target.reset();
    terminarSesionTrasMfa(tipo, cuerpo);
  } catch (error) {
    errorEl.textContent = 'No pudimos confirmar el código por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
    boton.innerHTML = '<i class="fa-solid fa-check"></i> Confirmar';
  }
}

async function manejarReenviarMfa(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('errorMfa');
  errorEl.textContent = '';
  errorEl.classList.remove('campo__exito');

  if (!mfaContexto) {
    errorEl.textContent = 'Tu sesión temporal venció por seguridad. Vuelve a iniciar sesión, solo toma un momento.';
    return;
  }

  const boton = evento.target;
  boton.disabled = true;

  try {
    const respuesta = await fetch(`${API_BASE}${rutaMfa('/mfa-reenviar')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mfaToken: mfaContexto.mfaToken }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));

    if (respuesta.status === 400 || respuesta.status === 401) {
      errorEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'No se pudo reenviar el código.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo reenviar el código');

    // Un nuevo codigo invalida el anterior: si el backend devolvio un
    // mfaToken nuevo (puede pasar al regenerarlo) lo actualizamos aqui.
    if (cuerpo.mfaToken) mfaContexto.mfaToken = cuerpo.mfaToken;
    errorEl.classList.add('campo__exito');
    errorEl.textContent = 'Te enviamos un código nuevo a tu correo.';
  } catch (error) {
    errorEl.textContent = 'No pudimos reenviar el código por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
  }
}

/* ==========================================================
   HU5: segundo paso del login cuando la cuenta (dueño o cliente)
   activo Google Authenticator. Mismo patron que el bloque de MFA de
   arriba (reutiliza terminarSesionTrasMfa, que solo mira "tipo" y el
   token/datos que vengan en cuerpo), pero sin "reenviar": el codigo
   de la app no lo manda este servidor, cambia solo cada 30 segundos.
   ========================================================== */

function inicializarTotp() {
  document.getElementById('formTotp').addEventListener('submit', manejarTotp);
}

function rutaTotp(sufijo) {
  return totpContexto.tipo === 'admin' ? `/admin/auth${sufijo}` : `/clientes/auth${sufijo}`;
}

async function manejarTotp(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('errorTotp');
  errorEl.textContent = '';

  if (!totpContexto) {
    errorEl.textContent = 'Tu sesión temporal venció por seguridad. Vuelve a iniciar sesión, solo toma un momento.';
    return;
  }

  const codigo = document.getElementById('totpCodigoLogin').value.trim();
  if (codigo.length !== 6) {
    errorEl.textContent = 'Faltan algunos dígitos: escribe el código completo de 6 dígitos.';
    return;
  }

  const boton = evento.target.querySelector('button[type="submit"]');
  boton.disabled = true;

  try {
    const respuesta = await fetch(`${API_BASE}${rutaTotp('/totp-confirmar-login')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ totpToken: totpContexto.totpToken, codigo }),
    });
    const cuerpo = await respuesta.json();

    if (respuesta.status === 400 || respuesta.status === 401) {
      errorEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'El código no es válido o ya venció.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo confirmar el código');

    const tipo = totpContexto.tipo;
    totpContexto = null;
    evento.target.reset();
    terminarSesionTrasMfa(tipo, cuerpo);
  } catch (error) {
    errorEl.textContent = 'No pudimos confirmar el código por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
    boton.innerHTML = '<i class="fa-solid fa-check"></i> Confirmar';
  }
}

/* ==========================================================
   H3: cambiar mi clave estando logueado (cliente). Pide la clave
   actual + la nueva, con el mismo checklist en vivo.
   ========================================================== */

let cumpleRequisitosCambiarClave = () => true;

function inicializarCambiarClaveCliente() {
  document.getElementById('formCambiarClaveCliente').addEventListener('submit', manejarCambiarClaveCliente);

  cumpleRequisitosCambiarClave = montarRequisitosClave(
    document.getElementById('cambiarClaveNueva'),
    document.getElementById('cambiarClaveRequisitos'),
    document.getElementById('cambiarClaveConfirmar'),
    document.getElementById('cambiarClaveCoincide')
  );
}

async function manejarCambiarClaveCliente(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('errorCambiarClave');
  const exitoEl = document.getElementById('exitoCambiarClave');
  errorEl.textContent = '';
  exitoEl.textContent = '';

  if (!cumpleRequisitosCambiarClave()) {
    errorEl.textContent = 'Casi listo: revisa que tu clave nueva cumpla los requisitos de la lista y que las dos claves sean iguales.';
    return;
  }

  const datos = {
    claveActual: document.getElementById('cambiarClaveActual').value,
    claveNueva: document.getElementById('cambiarClaveNueva').value,
  };

  const boton = evento.target.querySelector('button[type="submit"]');
  boton.disabled = true;

  try {
    const respuesta = await fetch(`${API_BASE}/clientes/auth/clave`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${obtenerTokenCliente()}`,
      },
      body: JSON.stringify(datos),
    });
    if (respuesta.status === 401) {
      cerrarSesionCliente();
      return;
    }
    const cuerpo = await respuesta.json();
    if (respuesta.status === 400) {
      errorEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'No se pudo cambiar tu clave.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo cambiar la clave');

    exitoEl.textContent = cuerpo.mensaje || 'Tu clave fue actualizada.';
    evento.target.reset();
  } catch (error) {
    errorEl.textContent = 'No pudimos cambiar tu clave por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
    boton.innerHTML = '<i class="fa-solid fa-check"></i> Guardar clave nueva';
  }
}

/* ==========================================================
   H#4: biometria (Android, Capacitor). Plugin verificado a mano
   (npm pack + lectura de dist/esm/*.js del paquete, no solo su
   documentacion): @aparajita/capacitor-biometric-auth registra su
   codigo nativo como 'BiometricAuthNative' (NO 'BiometricAuth', que
   es solo el nombre con el que el paquete de npm reexporta su propio
   wrapper JS). checkBiometry() e internalAuthenticate(opciones) son
   metodos nativos de verdad (proxy.checkBiometry, etc).

   Como este proyecto NO tiene bundler, nunca cargamos el paquete de
   npm en el navegador: llamamos DIRECTO al puente nativo que
   Capacitor ya inyecta solo en la app empacada de Android
   (window.Capacitor.Plugins.BiometricAuthNative). En la web normal
   window.Capacitor no existe, asi que todo esto queda deshabilitado
   solo (biometriaDisponible() devuelve false), y el sitio funciona
   exactamente igual que antes.
   ========================================================== */

const ADMIN_BIOMETRIA_KEY = 'autostyle_admin_biometria';
const CLIENTE_BIOMETRIA_KEY = 'autostyle_cliente_biometria';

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

// androidBiometryStrength: 1 = "strong" (huella/rostro reales, no un
// PIN de respaldo), el mismo valor que el paquete llama
// AndroidBiometryStrength.strong en dist/esm/definitions.js.
async function pedirHuella(motivo) {
  const plugin = pluginBiometriaNativo();
  if (!plugin) return false;
  try {
    await plugin.internalAuthenticate({
      reason: motivo,
      androidTitle: 'AutoStyle Detailing',
      androidSubtitle: motivo,
      androidBiometryStrength: 1,
    });
    return true;
  } catch (error) {
    // Cancelo o no coincidio la huella: no es un error de la app,
    // simplemente no se pudo desbloquear de esta forma.
    return false;
  }
}

// Se llama cada vez que se entra a #pantalla-cuenta (ver
// CARGADORES_PANTALLA / actualizarUICuenta): revisa si el celular
// tiene huella configurada y, si es asi, muestra el interruptor con
// el estado que haya quedado guardado la ultima vez.
async function actualizarFilaBiometriaCliente() {
  const fila = document.getElementById('filaBiometriaCliente');
  const toggle = document.getElementById('toggleBiometriaCliente');
  if (!fila || !toggle) return;

  if (!(await biometriaDisponible())) {
    fila.classList.add('oculto');
    return;
  }
  fila.classList.remove('oculto');
  toggle.checked = localStorage.getItem(CLIENTE_BIOMETRIA_KEY) === '1';
}

// El listener del interruptor se pone UNA SOLA VEZ (ver inicializarCuenta),
// no cada vez que se entra a la pantalla, para no acumular listeners.
function inicializarBiometriaCliente() {
  const toggle = document.getElementById('toggleBiometriaCliente');
  const errorEl = document.getElementById('errorBiometriaCliente');
  if (!toggle) return;

  toggle.addEventListener('change', async () => {
    errorEl.textContent = '';

    if (toggle.checked) {
      // Confirma con la huella UNA VEZ antes de activarlo, asi la
      // persona ya sabe que su huella si funciona para la proxima.
      const ok = await pedirHuella('Confirma tu huella para activar el desbloqueo rápido');
      if (!ok) {
        toggle.checked = false;
        errorEl.textContent = 'No pudimos confirmar tu huella. Inténtalo otra vez o escribe tu clave.';
        return;
      }
      localStorage.setItem(CLIENTE_BIOMETRIA_KEY, '1');
    } else {
      localStorage.removeItem(CLIENTE_BIOMETRIA_KEY);
    }
  });
}

/* ==========================================================
   HU5: Google Authenticator / TOTP opcional, lado del cliente
   (ver panelActivarTotpCliente/panelDesactivarTotpCliente en el
   HTML). El interruptor NO activa/desactiva nada por si solo: solo
   abre el panel correspondiente, y la activacion/desactivacion de
   verdad queda en manos de los botones "Confirmar" de cada panel
   (asi nunca queda "activado a medias" sin haber probado el primer
   codigo, ni "desactivado" sin confirmar la clave).
   ========================================================== */

// Se llama cada vez que se entra a #pantalla-cuenta (ver
// CARGADORES_PANTALLA / actualizarUICuenta): refleja el estado real
// que trae clienteSesion.TotpHabilitado y cierra cualquier panel que
// hubiera quedado abierto de una visita anterior.
function actualizarFilaTotpCliente() {
  const toggle = document.getElementById('toggleTotpCliente');
  if (!toggle || !clienteSesion) return;

  toggle.checked = !!clienteSesion.TotpHabilitado;
  document.getElementById('panelActivarTotpCliente').classList.add('oculto');
  document.getElementById('panelDesactivarTotpCliente').classList.add('oculto');
  document.getElementById('errorTotpCliente').textContent = '';
  document.getElementById('errorTotpCliente').classList.remove('campo__exito');
}

// El listener se pone UNA SOLA VEZ (ver DOMContentLoaded), igual que
// inicializarBiometriaCliente.
function inicializarTotpCliente() {
  const toggle = document.getElementById('toggleTotpCliente');
  const errorEl = document.getElementById('errorTotpCliente');
  if (!toggle) return;

  const panelActivar = document.getElementById('panelActivarTotpCliente');
  const panelDesactivar = document.getElementById('panelDesactivarTotpCliente');

  toggle.addEventListener('change', async () => {
    errorEl.textContent = '';
    errorEl.classList.remove('campo__exito');

    if (toggle.checked) {
      // Todavia NO queda activado: solo generamos el QR y abrimos el
      // panel para confirmar con el primer codigo (ver
      // btnConfirmarActivarTotpCliente). Si cancela o nunca confirma,
      // este secreto "pendiente" simplemente no sirve para nada.
      panelDesactivar.classList.add('oculto');
      document.getElementById('totpConfirmarCodigoCliente').value = '';
      document.getElementById('errorActivarTotpCliente').textContent = '';

      try {
        const respuesta = await fetch(`${API_BASE}/clientes/auth/totp-iniciar`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${obtenerTokenCliente()}` },
        });
        if (respuesta.status === 401) {
          cerrarSesionCliente();
          return;
        }
        const cuerpo = await respuesta.json();
        if (!respuesta.ok) throw new Error('No se pudo generar el código QR');

        document.getElementById('totpQrCliente').src = cuerpo.qr;
        document.getElementById('totpSecretoCliente').textContent = cuerpo.secreto;
        panelActivar.classList.remove('oculto');
      } catch (error) {
        console.error(error);
        errorEl.textContent = 'No pudimos generar el código QR por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
        toggle.checked = false; // vuelve al estado real: no se activo nada
      }
    } else {
      // Apagarlo de verdad pide la clave actual (ver
      // btnConfirmarDesactivarTotpCliente): es un cambio de seguridad
      // sensible, no basta con estar logueado.
      panelActivar.classList.add('oculto');
      document.getElementById('totpClaveDesactivarCliente').value = '';
      document.getElementById('errorDesactivarTotpCliente').textContent = '';
      panelDesactivar.classList.remove('oculto');
    }
  });

  document.getElementById('btnCancelarActivarTotpCliente').addEventListener('click', () => {
    panelActivar.classList.add('oculto');
    toggle.checked = !!(clienteSesion && clienteSesion.TotpHabilitado); // nunca se confirmo: vuelve a "apagado"
  });

  document.getElementById('btnCancelarDesactivarTotpCliente').addEventListener('click', () => {
    panelDesactivar.classList.add('oculto');
    toggle.checked = !!(clienteSesion && clienteSesion.TotpHabilitado); // nunca se confirmo: vuelve a "encendido"
  });

  document.getElementById('btnConfirmarActivarTotpCliente').addEventListener('click', async () => {
    const errorActivarEl = document.getElementById('errorActivarTotpCliente');
    errorActivarEl.textContent = '';

    const codigo = document.getElementById('totpConfirmarCodigoCliente').value.trim();
    if (codigo.length !== 6) {
      errorActivarEl.textContent = 'Faltan algunos dígitos: escribe el código completo de 6 dígitos.';
      return;
    }

    const boton = document.getElementById('btnConfirmarActivarTotpCliente');
    boton.disabled = true;

    try {
      const respuesta = await fetch(`${API_BASE}/clientes/auth/totp-confirmar-activacion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${obtenerTokenCliente()}` },
        body: JSON.stringify({ codigo }),
      });
      if (respuesta.status === 401) {
        cerrarSesionCliente();
        return;
      }
      const cuerpo = await respuesta.json();
      if (!respuesta.ok) {
        errorActivarEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'El código no es válido.';
        return;
      }

      clienteSesion.TotpHabilitado = true;
      localStorage.setItem(CLIENTE_KEY, JSON.stringify(clienteSesion));
      panelActivar.classList.add('oculto');
      toggle.checked = true;
      errorEl.classList.add('campo__exito');
      errorEl.textContent = cuerpo.mensaje || 'Google Authenticator fue activado.';
    } catch (error) {
      errorActivarEl.textContent = 'No pudimos confirmar el código por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
      console.error(error);
    } finally {
      boton.disabled = false;
    }
  });

  document.getElementById('btnConfirmarDesactivarTotpCliente').addEventListener('click', async () => {
    const errorDesactivarEl = document.getElementById('errorDesactivarTotpCliente');
    errorDesactivarEl.textContent = '';

    const claveActual = document.getElementById('totpClaveDesactivarCliente').value;
    if (!claveActual) {
      errorDesactivarEl.textContent = 'Escribe tu clave actual.';
      return;
    }

    const boton = document.getElementById('btnConfirmarDesactivarTotpCliente');
    boton.disabled = true;

    try {
      const respuesta = await fetch(`${API_BASE}/clientes/auth/totp-desactivar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${obtenerTokenCliente()}` },
        body: JSON.stringify({ claveActual }),
      });
      if (respuesta.status === 401) {
        cerrarSesionCliente();
        return;
      }
      const cuerpo = await respuesta.json();
      if (!respuesta.ok) {
        errorDesactivarEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'No se pudo desactivar.';
        return;
      }

      clienteSesion.TotpHabilitado = false;
      localStorage.setItem(CLIENTE_KEY, JSON.stringify(clienteSesion));
      panelDesactivar.classList.add('oculto');
      toggle.checked = false;
      errorEl.classList.add('campo__exito');
      errorEl.textContent = cuerpo.mensaje || 'Google Authenticator fue desactivado.';
    } catch (error) {
      errorDesactivarEl.textContent = 'No pudimos desactivar por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
      console.error(error);
    } finally {
      boton.disabled = false;
    }
  });
}

/* ==========================================================
   H#4: pantalla de desbloqueo rapido. Reemplaza a #pantalla-login
   como primera pantalla SOLO cuando, en la app de Android, ya hay
   una sesion guardada (dueño o cliente) Y esa cuenta activo el
   desbloqueo con huella la vez anterior (ver debeOfrecerDesbloqueo,
   llamado desde DOMContentLoaded).
   ========================================================== */

let desbloqueoContexto = null; // { tipo: 'admin'|'cliente' }

function debeOfrecerDesbloqueo(tipo) {
  if (tipo === 'admin') {
    return !!localStorage.getItem(TOKEN_KEY) && localStorage.getItem(ADMIN_BIOMETRIA_KEY) === '1';
  }
  return !!localStorage.getItem(CLIENTE_TOKEN_KEY) && localStorage.getItem(CLIENTE_BIOMETRIA_KEY) === '1';
}

function inicializarDesbloqueoRapido() {
  document.getElementById('btnIntentarDesbloqueo').addEventListener('click', manejarIntentarDesbloqueo);
  document.getElementById('btnUsarClaveEnVezDeHuella').addEventListener('click', () => {
    desbloqueoContexto = null;
    mostrarPantalla('login', { empujarHistorial: false });
  });
}

async function manejarIntentarDesbloqueo() {
  const errorEl = document.getElementById('errorDesbloqueo');
  errorEl.textContent = '';

  if (!desbloqueoContexto) return;

  const boton = document.getElementById('btnIntentarDesbloqueo');
  boton.disabled = true;

  // Si entre tanto el celular ya no tiene huella disponible (la
  // desactivaron en Ajustes de Android, por ejemplo), no insistimos:
  // directo a pedir la clave normal.
  if (!(await biometriaDisponible())) {
    errorEl.textContent = 'Tu huella ya no está disponible en este celular. Escribe tu clave.';
    boton.disabled = false;
    return;
  }

  const ok = await pedirHuella('Usa tu huella para entrar a AutoStyle Detailing');
  boton.disabled = false;
  if (!ok) {
    errorEl.textContent = 'No se pudo confirmar tu huella. Intenta de nuevo o escribe tu clave.';
    return;
  }

  const tipo = desbloqueoContexto.tipo;
  desbloqueoContexto = null;

  if (tipo === 'admin') {
    window.location.href = '/admin/index.html';
    return;
  }
  mostrarPantalla('inicio', { empujarHistorial: false });
}

/* ==========================================================
   H#21: "MIS VEHICULOS" (lado del cliente logueado). Mismos
   campos que usa el panel del dueño, pero aqui el ClienteID
   siempre sale del token (ver vehiculosClienteRoutes.js).
   ========================================================== */

async function cargarMisVehiculos() {
  if (!clienteSesion) return;

  const contenedor = document.getElementById('vehiculosLista');
  if (contenedor) contenedor.innerHTML = '<p class="estado-carga">Cargando...</p>';

  try {
    const respuesta = await fetch(`${API_BASE}/clientes/vehiculos`, {
      headers: { Authorization: `Bearer ${obtenerTokenCliente()}` },
    });
    if (respuesta.status === 401) {
      cerrarSesionCliente();
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo cargar tus vehiculos');

    misVehiculosCache = await respuesta.json();

    if (contenedor) {
      contenedor.innerHTML = misVehiculosCache.length
        ? misVehiculosCache.map(tarjetaVehiculo).join('')
        : '<p class="estado-vacio">Aún no tienes vehículos guardados. Agrega el primero aquí abajo y quedará listo para cotizar.</p>';
    }
  } catch (error) {
    if (contenedor) contenedor.innerHTML = '<p class="estado-error">No pudimos cargar tus vehículos en este momento. Recarga la página en unos segundos.</p>';
    console.error(error);
  }
}

function tarjetaVehiculo(v) {
  return `
    <div class="vehiculo-card">
      <span class="vehiculo-card__icono"><i class="fa-solid fa-car"></i></span>
      <div class="vehiculo-card__cuerpo">
        <strong>${escaparTexto(v.Marca)} ${escaparTexto(v.Modelo)}${v.Anio ? ' ' + v.Anio : ''}</strong>
        <small>Placa ${escaparTexto(v.Placa)}${v.Color ? ' · ' + escaparTexto(v.Color) : ''}</small>
      </div>
      <button type="button" class="vehiculo-card__borrar" data-borrar-vehiculo="${v.VehiculoID}" aria-label="Eliminar vehículo"><i class="fa-solid fa-trash"></i></button>
    </div>
  `;
}

function inicializarVehiculos() {
  document.getElementById('formVehiculoNuevo').addEventListener('submit', manejarAgregarVehiculo);
  cascadaVehiculoCuenta.conectar();

  // Un solo listener para todos los botones de borrar (se repintan
  // seguido, asi que no tiene sentido agregarles uno a cada uno).
  document.getElementById('vehiculosLista').addEventListener('click', (evento) => {
    const boton = evento.target.closest('[data-borrar-vehiculo]');
    if (!boton) return;
    if (!window.confirm('¿Eliminar este vehículo?')) return;
    manejarBorrarVehiculo(Number(boton.dataset.borrarVehiculo));
  });
}

/* ==========================================================
   CATALOGO DE VEHICULOS EN CASCADA: marca -> modelo -> año.
   Se usa en dos formularios: "Agregar vehiculo" (Mis vehiculos) y el
   paso 1 del cotizador para invitados. Es la MISMA logica para los dos
   (crearCascadaVehiculo), solo cambian los IDs de los elementos.

   Igual que las ubicaciones: nada viene precargado, cada lista se
   pide por AJAX a la base de datos (/api/catalogo-vehiculos) solo
   cuando se elige el paso anterior, y solo se repinta el selector que
   cambia. Cada lista se descarga una sola vez (cache en memoria y en
   sessionStorage) y una respuesta que llega tarde, cuando la persona
   ya cambio de opcion, se ignora.

   Si el carro no esta en el catalogo: "Otra marca" / "Otro modelo"
   habilita un campo de texto, y el año se escribe a mano. Lo que se
   guarda sigue siendo texto (marca, modelo, año), igual que antes.
   ========================================================== */

function pedirCatalogoVehiculos(ruta) {
  return pedirJsonCacheado(`catalogo-vehiculos/${ruta}`);
}

// ids: { marca, marcaOtra, campoModelo, modelo, modeloOtro, campoAnio, anio, anioLibre, error }
function crearCascadaVehiculo(ids) {
  const el = (clave) => document.getElementById(ids[clave]);
  const mostrar = (clave, visible) => el(clave).classList.toggle('oculto', !visible);
  const mostrarError = (mensaje) => {
    const errorEl = document.getElementById(ids.error);
    if (errorEl) errorEl.textContent = mensaje || '';
  };
  const version = { modelo: 0, anio: 0 }; // sube cada vez que ese paso se reinicia o recarga

  // El año se escribe a mano (carro o modelo que no esta en el catalogo).
  function activarAnioLibre() {
    mostrar('campoAnio', true);
    mostrar('anio', false);
    mostrar('anioLibre', true);
  }

  function reiniciarAnio() {
    version.anio += 1;
    el('anio').innerHTML = '';
    el('anio').disabled = true;
    el('anioLibre').value = '';
    mostrar('campoAnio', false);
  }

  // Modelo y año en blanco y apagados (se llama al cambiar la marca).
  function reiniciarModeloYAnio() {
    version.modelo += 1;
    el('modelo').innerHTML = '';
    el('modelo').disabled = true;
    el('modeloOtro').value = '';
    reiniciarAnio();
    mostrar('campoModelo', false);
  }

  async function alCambiarMarca() {
    mostrarError('');
    reiniciarModeloYAnio();

    const valor = el('marca').value;
    mostrar('marcaOtra', valor === 'otra');
    if (!valor) return;

    mostrar('campoModelo', true);

    if (valor === 'otra') {
      // Marca que no esta en el catalogo: modelo y año tambien se escriben.
      mostrar('modelo', false);
      mostrar('modeloOtro', true);
      activarAnioLibre();
      return;
    }

    const modelo = el('modelo');
    mostrar('modelo', true);
    mostrar('modeloOtro', false);
    modelo.disabled = true;
    modelo.innerHTML = '<option value="">Cargando...</option>';

    const versionAlPedir = version.modelo;
    try {
      const modelos = await pedirCatalogoVehiculos(`marcas/${valor}/modelos`);
      if (versionAlPedir !== version.modelo) return; // la persona ya cambio de marca
      modelo.innerHTML =
        '<option value="">Elige el modelo</option>' +
        modelos.map((m) => `<option value="${m.ModeloID}">${escaparTexto(m.Nombre)}</option>`).join('') +
        '<option value="otro">Otro modelo…</option>';
      modelo.disabled = false;
    } catch (error) {
      if (versionAlPedir !== version.modelo) return;
      console.error(error);
      // Si la lista no llega, igual se puede escribir el modelo a mano.
      mostrar('modelo', false);
      mostrar('modeloOtro', true);
      activarAnioLibre();
      mostrarError('No pudimos cargar los modelos de esa marca: escribe el modelo y el año a mano.');
    }
  }

  async function alCambiarModelo() {
    mostrarError('');
    reiniciarAnio();

    const valor = el('modelo').value;
    mostrar('modeloOtro', valor === 'otro');
    if (!valor) return;

    if (valor === 'otro') {
      activarAnioLibre();
      return;
    }

    const anio = el('anio');
    mostrar('campoAnio', true);
    mostrar('anio', true);
    mostrar('anioLibre', false);
    anio.disabled = true;
    anio.innerHTML = '<option value="">Cargando...</option>';

    const versionAlPedir = version.anio;
    try {
      const anios = await pedirCatalogoVehiculos(`modelos/${valor}/anios`);
      if (versionAlPedir !== version.anio) return; // la persona ya cambio de modelo
      anio.innerHTML =
        '<option value="">Elige el año</option>' + anios.map((a) => `<option value="${a}">${a}</option>`).join('');
      anio.disabled = false;
    } catch (error) {
      if (versionAlPedir !== version.anio) return;
      console.error(error);
      activarAnioLibre();
      mostrarError('No pudimos cargar los años de ese modelo: escribe el año a mano.');
    }
  }

  // Llena el selector de marcas (solo la primera vez que se muestra el formulario).
  async function preparar() {
    const select = el('marca');
    if (select.dataset.cargado === 'si') return;
    try {
      const marcas = await pedirCatalogoVehiculos('marcas');
      select.innerHTML =
        '<option value="">Elige la marca</option>' +
        marcas.map((marca) => `<option value="${marca.MarcaID}">${escaparTexto(marca.Nombre)}</option>`).join('') +
        '<option value="otra">Otra marca…</option>';
      select.dataset.cargado = 'si';
    } catch (error) {
      // Sin catalogo no se bloquea el registro: se pasa a escribir a mano.
      // (dataset.cargado queda vacio, asi se reintenta la proxima vez.)
      console.error(error);
      select.innerHTML = '<option value="otra">Otra marca…</option>';
      select.value = 'otra';
      alCambiarMarca();
    }
  }

  // Los datos del vehiculo como texto (listos para guardar), o { error }.
  function leer() {
    const marcaSelect = el('marca');
    const modeloSelect = el('modelo');
    const marcaLibre = marcaSelect.value === 'otra';
    const modeloLibre = marcaLibre || modeloSelect.value === 'otro' || modeloSelect.classList.contains('oculto');

    const marca = marcaLibre
      ? el('marcaOtra').value.trim()
      : (marcaSelect.selectedOptions[0] && marcaSelect.value ? marcaSelect.selectedOptions[0].textContent : '');
    if (!marca) return { error: marcaLibre ? 'Escribe la marca del vehículo.' : 'Elige la marca del vehículo.' };

    const modelo = modeloLibre
      ? el('modeloOtro').value.trim()
      : (modeloSelect.selectedOptions[0] && modeloSelect.value ? modeloSelect.selectedOptions[0].textContent : '');
    if (!modelo) return { error: modeloLibre ? 'Escribe el modelo del vehículo.' : 'Elige el modelo del vehículo.' };

    const anioLibre = !el('anioLibre').classList.contains('oculto');
    const anio = (anioLibre ? el('anioLibre').value : el('anio').value).trim();

    return { marca, modelo, anio: anio || null };
  }

  function reiniciar() {
    el('marca').value = '';
    el('marcaOtra').value = '';
    alCambiarMarca();
    // Si el catalogo no habia cargado (modo "escribir a mano"), se reintenta.
    if (el('marca').dataset.cargado !== 'si') preparar();
  }

  function conectar() {
    el('marca').addEventListener('change', alCambiarMarca);
    el('modelo').addEventListener('change', alCambiarModelo);
  }

  return { preparar, leer, reiniciar, conectar };
}

const cascadaVehiculoCuenta = crearCascadaVehiculo({
  marca: 'vehMarca',
  marcaOtra: 'vehMarcaOtra',
  campoModelo: 'campoVehModelo',
  modelo: 'vehModelo',
  modeloOtro: 'vehModeloOtro',
  campoAnio: 'campoVehAnio',
  anio: 'vehAnio',
  anioLibre: 'vehAnioLibre',
  error: 'errorVehiculoNuevo',
});

const cascadaVehiculoCotizador = crearCascadaVehiculo({
  marca: 'cotMarca',
  marcaOtra: 'cotMarcaOtra',
  campoModelo: 'campoCotModelo',
  modelo: 'cotModelo',
  modeloOtro: 'cotModeloOtro',
  campoAnio: 'campoCotAnio',
  anio: 'cotAnio',
  anioLibre: 'cotAnioLibre',
  error: 'errorCotizadorAgregar',
});

async function manejarAgregarVehiculo(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('errorVehiculoNuevo');
  errorEl.textContent = '';

  const elegido = cascadaVehiculoCuenta.leer();
  if (elegido.error) {
    errorEl.textContent = elegido.error;
    return;
  }

  const datos = {
    marca: elegido.marca,
    modelo: elegido.modelo,
    anio: elegido.anio,
    placa: document.getElementById('vehPlaca').value.trim(),
    color: document.getElementById('vehColor').value.trim(),
  };

  const boton = evento.target.querySelector('button[type="submit"]');
  boton.disabled = true;

  try {
    const respuesta = await fetch(`${API_BASE}/clientes/vehiculos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${obtenerTokenCliente()}` },
      body: JSON.stringify(datos),
    });
    const cuerpo = await respuesta.json();

    if (respuesta.status === 400) {
      errorEl.textContent = Object.values(cuerpo.campos || {}).join(' ') || cuerpo.mensaje || 'Revisa los datos.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo agregar el vehiculo');

    evento.target.reset();
    cascadaVehiculoCuenta.reiniciar();
    await cargarMisVehiculos();
  } catch (error) {
    errorEl.textContent = 'No pudimos agregar el vehículo por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
  }
}

async function manejarBorrarVehiculo(vehiculoId) {
  try {
    const respuesta = await fetch(`${API_BASE}/clientes/vehiculos/${vehiculoId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${obtenerTokenCliente()}` },
    });
    // 204 No Content no trae cuerpo que parsear.
    if (!respuesta.ok && respuesta.status !== 204) throw new Error('No se pudo eliminar el vehiculo');
    await cargarMisVehiculos();
  } catch (error) {
    console.error(error);
  }
}

/* ==========================================================
   H#22: COTIZADOR ESTILO CARRITO. Logueado elige entre sus
   vehiculos guardados; invitado escribe los datos del vehiculo
   directo aqui (se crea junto con el pedido, ver pedidosService).
   ========================================================== */

async function prepararCotizador() {
  document.getElementById('errorCotizadorAgregar').textContent = '';
  document.getElementById('errorCotizadorEnviar').textContent = '';

  if (!serviciosCache.length) await cargarServicios();
  renderServiciosCotizador();

  const envoltorioGuardado = document.getElementById('cotizadorVehiculoGuardado');
  const envoltorioNuevo = document.getElementById('cotizadorVehiculoNuevo');
  const sinVehiculos = document.getElementById('cotizadorSinVehiculos');
  const datosInvitado = document.getElementById('cotizadorDatosInvitado');

  if (clienteSesion) {
    datosInvitado.classList.add('oculto');
    if (!misVehiculosCache.length) await cargarMisVehiculos();

    if (misVehiculosCache.length) {
      envoltorioGuardado.classList.remove('oculto');
      envoltorioNuevo.classList.add('oculto');
      sinVehiculos.classList.add('oculto');
      const select = document.getElementById('cotVehiculoGuardado');
      select.innerHTML = misVehiculosCache
        .map((v) => `<option value="${v.VehiculoID}">${escaparTexto(v.Marca)} ${escaparTexto(v.Modelo)} - ${escaparTexto(v.Placa)}</option>`)
        .join('');
    } else {
      // Un cliente logueado nunca manda un vehiculo nuevo desde aqui
      // (eso es cosa de "Mis vehiculos"): si no tiene ninguno, lo
      // mandamos a agregar uno antes de poder cotizar.
      envoltorioGuardado.classList.add('oculto');
      envoltorioNuevo.classList.add('oculto');
      sinVehiculos.classList.remove('oculto');
    }
  } else {
    datosInvitado.classList.remove('oculto');
    envoltorioGuardado.classList.add('oculto');
    envoltorioNuevo.classList.remove('oculto');
    sinVehiculos.classList.add('oculto');
    cascadaVehiculoCotizador.preparar();
  }

  renderCarrito();
  prepararUbicacion();
}

function renderServiciosCotizador() {
  const contenedor = document.getElementById('cotizadorServicios');
  contenedor.innerHTML = serviciosCache.length
    ? serviciosCache
        .map(
          (s) => `
    <label class="cotizador__servicio">
      <input type="checkbox" value="${s.ServicioID}" />
      <span class="cotizador__servicio-nombre">${escaparTexto(s.Nombre)}</span>
      <span class="cotizador__servicio-precio">₡${Number(s.Precio).toLocaleString('es-CR')}</span>
    </label>`
        )
        .join('')
    : '<p class="estado-vacio">No hay servicios disponibles.</p>';
}

function manejarAgregarAlCarrito() {
  const errorEl = document.getElementById('errorCotizadorAgregar');
  errorEl.textContent = '';

  if (clienteSesion && !misVehiculosCache.length) {
    errorEl.textContent = 'Para cotizar, primero agrega tu vehículo en "Mis vehículos". Te toma un minuto.';
    return;
  }

  const serviciosElegidos = Array.from(document.querySelectorAll('#cotizadorServicios input:checked')).map((input) => Number(input.value));
  if (serviciosElegidos.length === 0) {
    errorEl.textContent = 'Marca al menos un servicio para este vehículo y lo agregamos al carrito.';
    return;
  }

  let entrada;

  if (clienteSesion) {
    const vehiculoId = Number(document.getElementById('cotVehiculoGuardado').value);
    const vehiculo = misVehiculosCache.find((v) => v.VehiculoID === vehiculoId);
    if (!vehiculo) {
      errorEl.textContent = 'Elige un vehículo válido.';
      return;
    }
    entrada = {
      tempId: Date.now(),
      vehiculoId,
      etiqueta: `${vehiculo.Marca} ${vehiculo.Modelo} - ${vehiculo.Placa}`,
    };
  } else {
    const elegido = cascadaVehiculoCotizador.leer();
    if (elegido.error) {
      errorEl.textContent = elegido.error;
      return;
    }
    const placa = document.getElementById('cotPlaca').value.trim();
    const color = document.getElementById('cotColor').value.trim();

    if (!placa) {
      errorEl.textContent = 'Escribe la placa para identificar tu vehículo.';
      return;
    }

    entrada = {
      tempId: Date.now(),
      vehiculoNuevo: { marca: elegido.marca, modelo: elegido.modelo, anio: elegido.anio, placa, color },
      etiqueta: `${elegido.marca} ${elegido.modelo} - ${placa.toUpperCase()}`,
    };
  }

  entrada.servicios = serviciosElegidos.map((id) => serviciosCache.find((s) => s.ServicioID === id)).filter(Boolean);
  carrito.push(entrada);

  // Limpia los pasos 1 y 2 para que sea facil agregar el siguiente vehiculo.
  document.querySelectorAll('#cotizadorServicios input:checked').forEach((input) => {
    input.checked = false;
  });
  ['cotPlaca', 'cotColor'].forEach((id) => {
    document.getElementById(id).value = '';
  });
  cascadaVehiculoCotizador.reiniciar();

  renderCarrito();
}

function renderCarrito() {
  const contenedor = document.getElementById('carritoLista');
  const totalEl = document.getElementById('carritoTotal');
  if (!contenedor || !totalEl) return;

  if (carrito.length === 0) {
    contenedor.innerHTML = '<p class="estado-vacio">Todavía no agregas ningún vehículo.</p>';
    totalEl.textContent = '₡0';
    return;
  }

  let total = 0;
  contenedor.innerHTML = carrito
    .map((entrada) => {
      const subtotal = entrada.servicios.reduce((suma, s) => suma + Number(s.Precio), 0);
      total += subtotal;
      return `
      <div class="carrito-item">
        <div class="carrito-item__cabeza">
          <div>
            <strong>${escaparTexto(entrada.etiqueta)}</strong>
            <small>${entrada.servicios.length} servicio(s)</small>
          </div>
          <button type="button" class="carrito-item__quitar" data-quitar-carrito="${entrada.tempId}" aria-label="Quitar del carrito"><i class="fa-solid fa-trash"></i></button>
        </div>
        <ul class="carrito-item__servicios">
          ${entrada.servicios.map((s) => `<li><span>${escaparTexto(s.Nombre)}</span><span>₡${Number(s.Precio).toLocaleString('es-CR')}</span></li>`).join('')}
        </ul>
        <div class="carrito-item__subtotal">₡${subtotal.toLocaleString('es-CR')}</div>
      </div>`;
    })
    .join('');

  totalEl.textContent = `₡${total.toLocaleString('es-CR')}`;
}

async function manejarEnviarCotizacion() {
  const errorEl = document.getElementById('errorCotizadorEnviar');
  errorEl.textContent = '';

  if (carrito.length === 0) {
    errorEl.textContent = 'Tu carrito está vacío: agrega un vehículo con sus servicios y luego envía la cotización.';
    return;
  }

  const ubicacion = leerUbicacionElegida();
  if (!ubicacion) {
    errorEl.textContent = 'Cuéntanos dónde atendemos tu vehículo: completa la ubicación del paso 4.';
    return;
  }

  const cuerpo = {
    vehiculos: carrito.map((entrada) => ({
      vehiculoId: entrada.vehiculoId,
      vehiculoNuevo: entrada.vehiculoNuevo,
      servicios: entrada.servicios.map((s) => s.ServicioID),
    })),
    ubicacion,
    notas: document.getElementById('cotNotas').value.trim(),
  };

  if (!clienteSesion) {
    cuerpo.invitado = {
      nombre: document.getElementById('cotNombre').value.trim(),
      telefono: document.getElementById('cotTelefono').value.trim(),
      email: document.getElementById('cotCorreo').value.trim(),
    };
  }

  const boton = document.getElementById('btnEnviarCotizacion');
  boton.disabled = true;
  boton.textContent = 'Enviando...';

  try {
    const encabezados = { 'Content-Type': 'application/json' };
    if (clienteSesion) encabezados.Authorization = `Bearer ${obtenerTokenCliente()}`;

    const respuesta = await fetch(`${API_BASE}/pedidos`, {
      method: 'POST',
      headers: encabezados,
      body: JSON.stringify(cuerpo),
    });

    const datos = await respuesta.json();

    if (respuesta.status === 400 || respuesta.status === 401) {
      errorEl.textContent = Object.values(datos.campos || {}).join(' ') || datos.mensaje || 'Revisa los datos del carrito.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo enviar la cotizacion');

    ultimoCodigoGenerado = datos.pedido.CodigoSeguimiento;
    document.getElementById('cotizadorCodigoGenerado').textContent = ultimoCodigoGenerado;

    carrito = [];
    renderCarrito();
    reiniciarUbicacionCotizador();
    document.getElementById('cotNotas').value = '';
    ['cotNombre', 'cotTelefono', 'cotCorreo'].forEach((id) => {
      const campo = document.getElementById(id);
      if (campo) campo.value = '';
    });

    mostrarPantalla('cotizador-confirmacion');
  } catch (error) {
    errorEl.textContent = 'No pudimos enviar tu cotización por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  } finally {
    boton.disabled = false;
    boton.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Enviar cotización';
  }
}

/* ==========================================================
   UBICACION EN CASCADA: pais -> nivel 1 -> nivel 2 -> nivel 3
   (CR: provincia/canton/distrito; PA: provincia/distrito/
   corregimiento; NI: departamento/municipio/distrito).

   Nada viene precargado: cada lista se pide por AJAX a la base de
   datos (/api/ubicaciones) SOLO cuando se elige el nivel anterior, y
   solo se vuelve a pintar el selector que cambia (la pagina nunca se
   recarga). Tecnicas para gastar menos y sentirse mas rapido:
     - cada lista se pide UNA sola vez: queda en memoria (Map) y en
       sessionStorage, y si se vuelve a elegir lo mismo no hay red;
     - si la persona cambia de opcion antes de que llegue una
       respuesta, esa respuesta vieja se ignora (versionCascada);
     - mientras carga, el selector se deshabilita y dice "Cargando...".
   ========================================================== */

const PREFIJO_CACHE_UBICACION = 'autostyle_ubi:';
const ubicacionesCache = new Map(); // ruta -> Promise con la respuesta del API
const versionCascada = { 1: 0, 2: 0, 3: 0 }; // sube cada vez que un nivel se reinicia o recarga
let paisUbicacionActual = null; // { PaisID, Nombre, EtiquetaNivel1, EtiquetaNivel2, EtiquetaNivel3 }

function leerCacheUbicacion(ruta) {
  try {
    const guardado = sessionStorage.getItem(PREFIJO_CACHE_UBICACION + ruta);
    return guardado ? JSON.parse(guardado) : null;
  } catch (error) {
    return null; // sessionStorage puede no estar disponible: se sigue sin cache
  }
}

function guardarCacheUbicacion(ruta, datos) {
  try {
    sessionStorage.setItem(PREFIJO_CACHE_UBICACION + ruta, JSON.stringify(datos));
  } catch (error) {
    /* sin cache, no pasa nada */
  }
}

// Pide un JSON al API (AJAX) y lo guarda en memoria y en sessionStorage:
// la misma lista nunca se descarga dos veces. La usan los selectores en
// cascada de ubicaciones y el catalogo de vehiculos.
function pedirJsonCacheado(rutaApi) {
  if (ubicacionesCache.has(rutaApi)) return ubicacionesCache.get(rutaApi);

  const guardado = leerCacheUbicacion(rutaApi);
  const promesa = guardado
    ? Promise.resolve(guardado)
    : fetch(`${API_BASE}/${rutaApi}`).then(async (respuesta) => {
        if (!respuesta.ok) throw new Error('No se pudo cargar la lista');
        const datos = await respuesta.json();
        guardarCacheUbicacion(rutaApi, datos);
        return datos;
      });

  ubicacionesCache.set(rutaApi, promesa);
  promesa.catch(() => ubicacionesCache.delete(rutaApi)); // si falla, se puede reintentar
  return promesa;
}

function pedirUbicaciones(ruta) {
  return pedirJsonCacheado(`ubicaciones/${ruta}`);
}

function mostrarErrorUbicacion(mensaje) {
  document.getElementById('errorCotizadorUbicacion').textContent = mensaje || '';
}

// Deja vacios, ocultos y deshabilitados los niveles desde "desde" hasta el 3.
function reiniciarNivelesUbicacion(desde) {
  for (let nivel = desde; nivel <= 3; nivel += 1) {
    versionCascada[nivel] += 1; // invalida cualquier respuesta que venga en camino para ese nivel
    const select = document.getElementById(`cotNivel${nivel}`);
    select.innerHTML = '';
    select.disabled = true;
    document.getElementById(`campoNivel${nivel}`).classList.add('oculto');
  }
}

// Pide la lista de un nivel y pinta SOLO ese selector. Devuelve la lista, o
// null si mientras esperaba la persona cambio de opcion (respuesta vieja).
async function cargarNivelUbicacion(nivel, ruta, etiqueta) {
  const campo = document.getElementById(`campoNivel${nivel}`);
  const select = document.getElementById(`cotNivel${nivel}`);
  const version = (versionCascada[nivel] += 1);

  document.getElementById(`etiquetaNivel${nivel}`).textContent = etiqueta;
  campo.classList.remove('oculto');
  select.disabled = true;
  select.innerHTML = '<option value="">Cargando...</option>';

  try {
    const datos = await pedirUbicaciones(ruta);
    if (version !== versionCascada[nivel]) return null;

    const items = Array.isArray(datos) ? datos : datos.items;
    if (items.length === 0) {
      // Ese lugar no tiene un nivel siguiente en la base (ej. un municipio de
      // Nicaragua que no es Managua): el selector simplemente no aparece.
      select.innerHTML = '';
      campo.classList.add('oculto');
      return [];
    }

    select.innerHTML =
      `<option value="">Elige ${escaparTexto(etiqueta.toLowerCase())}</option>` +
      items.map((item) => `<option value="${item.UbicacionID}">${escaparTexto(item.Nombre)}</option>`).join('');
    select.disabled = false;
    return items;
  } catch (error) {
    if (version !== versionCascada[nivel]) return null;
    console.error(error);
    select.innerHTML = '<option value="">No se pudo cargar</option>';
    mostrarErrorUbicacion('No pudimos cargar esa lista. Revisa tu conexión e intenta de nuevo.');
    return null;
  }
}

// Llena el selector de paises (solo la primera vez que se entra al cotizador).
async function prepararUbicacion() {
  const select = document.getElementById('cotPais');
  if (select.dataset.cargado === 'si') return;
  try {
    const paises = await pedirUbicaciones('paises');
    select.innerHTML =
      '<option value="">Elige un país</option>' +
      paises.map((pais) => `<option value="${pais.PaisID}">${escaparTexto(pais.Nombre)}</option>`).join('');
    select.dataset.cargado = 'si';
  } catch (error) {
    console.error(error);
    select.innerHTML = '<option value="">No se pudieron cargar los países</option>';
    mostrarErrorUbicacion('No pudimos cargar los países. Vuelve a entrar a esta pantalla para reintentar.');
  }
}

async function alCambiarPais() {
  mostrarErrorUbicacion('');
  reiniciarNivelesUbicacion(1);
  paisUbicacionActual = null;

  const paisId = document.getElementById('cotPais').value;
  if (!paisId) return;

  const ruta = `paises/${paisId}/divisiones`;
  const versionAlPedir = versionCascada[1];
  try {
    // La respuesta trae { pais, items }: el nombre que ese pais le da a cada nivel
    const datos = await pedirUbicaciones(ruta);
    if (versionAlPedir !== versionCascada[1]) return;
    paisUbicacionActual = datos.pais;
    await cargarNivelUbicacion(1, ruta, datos.pais.EtiquetaNivel1);
  } catch (error) {
    console.error(error);
    mostrarErrorUbicacion('No pudimos cargar esa lista. Revisa tu conexión e intenta de nuevo.');
  }
}

async function alCambiarNivel1() {
  mostrarErrorUbicacion('');
  reiniciarNivelesUbicacion(2);
  const id = document.getElementById('cotNivel1').value;
  if (!id || !paisUbicacionActual) return;
  await cargarNivelUbicacion(2, `${id}/hijos`, paisUbicacionActual.EtiquetaNivel2);
}

async function alCambiarNivel2() {
  mostrarErrorUbicacion('');
  reiniciarNivelesUbicacion(3);
  const id = document.getElementById('cotNivel2').value;
  if (!id || !paisUbicacionActual) return;
  await cargarNivelUbicacion(3, `${id}/hijos`, paisUbicacionActual.EtiquetaNivel3);
}

// La ubicacion lista para mandar al pedido, o null si falta elegir algo.
// El nivel 3 solo se exige si ese lugar tiene (el selector esta visible).
function leerUbicacionElegida() {
  const paisId = Number(document.getElementById('cotPais').value);
  const nivel1Id = Number(document.getElementById('cotNivel1').value);
  const nivel2Id = Number(document.getElementById('cotNivel2').value);
  const nivel3Visible = !document.getElementById('campoNivel3').classList.contains('oculto');
  const nivel3Id = Number(document.getElementById('cotNivel3').value);

  if (!paisId || !nivel1Id || !nivel2Id || (nivel3Visible && !nivel3Id)) return null;

  return {
    paisId,
    nivel1Id,
    nivel2Id,
    nivel3Id: nivel3Visible ? nivel3Id : null,
    otrasSenas: document.getElementById('cotOtrasSenas').value.trim(),
  };
}

function reiniciarUbicacionCotizador() {
  document.getElementById('cotPais').value = '';
  reiniciarNivelesUbicacion(1);
  paisUbicacionActual = null;
  document.getElementById('cotOtrasSenas').value = '';
  mostrarErrorUbicacion('');
}

// "Distrito, Canton, Provincia, Pais" a partir de un pedido que viene del API.
function textoUbicacionPedido(pedido) {
  if (!pedido.PaisNombre) return '';
  return [pedido.Nivel3Nombre, pedido.Nivel2Nombre, pedido.Nivel1Nombre, pedido.PaisNombre].filter(Boolean).join(', ');
}

function inicializarCotizador() {
  cascadaVehiculoCotizador.conectar();
  document.getElementById('cotPais').addEventListener('change', alCambiarPais);
  document.getElementById('cotNivel1').addEventListener('change', alCambiarNivel1);
  document.getElementById('cotNivel2').addEventListener('change', alCambiarNivel2);
  document.getElementById('btnAgregarAlCarrito').addEventListener('click', manejarAgregarAlCarrito);
  document.getElementById('btnEnviarCotizacion').addEventListener('click', manejarEnviarCotizacion);

  document.getElementById('carritoLista').addEventListener('click', (evento) => {
    const boton = evento.target.closest('[data-quitar-carrito]');
    if (!boton) return;
    const tempId = Number(boton.dataset.quitarCarrito);
    carrito = carrito.filter((entrada) => entrada.tempId !== tempId);
    renderCarrito();
  });

  document.getElementById('btnVerSeguimientoDesdeConfirmacion').addEventListener('click', () => {
    mostrarPantalla('seguimiento');
  });
}

/* ==========================================================
   H#23: SEGUIMIENTO DE PEDIDOS, estilo "donde viene mi paquete".
   Logueado ve su lista automatico; cualquiera (incluso invitado)
   puede buscar por el codigo que le dimos al cotizar.
   ========================================================== */

const ORDEN_SEGUIMIENTO = ['En revision', 'Reserva confirmada', 'Reserva realizada', 'Servicio hecho'];

function badgeEstadoPedido(estado) {
  if (estado === 'Cancelada') return '<span class="pedido-card__badge">Cancelada</span>';
  if (estado === 'Pagada') return '<span class="pedido-card__badge pedido-card__badge--pagada">Pagada</span>';
  return '';
}

function construirStepperPedido(estado) {
  if (estado === 'Cancelada') {
    return '<p class="estado-error" style="margin:8px 0 16px;">Esta cotización fue cancelada.</p>';
  }

  const indiceActual = estado === 'Pagada' ? ORDEN_SEGUIMIENTO.length - 1 : Math.max(0, ORDEN_SEGUIMIENTO.indexOf(estado));

  const pasos = ORDEN_SEGUIMIENTO.map((paso, indice) => {
    const hecho = indice <= indiceActual;
    const actual = indice === indiceActual && estado !== 'Pagada';
    return `
      <div class="seguimiento__paso ${hecho ? 'seguimiento__paso--hecho' : ''} ${actual ? 'seguimiento__paso--actual' : ''}">
        <span class="seguimiento__paso-punto"><i class="fa-solid ${hecho ? 'fa-check' : 'fa-circle'}"></i></span>
        <span class="seguimiento__paso-texto">${paso}</span>
      </div>`;
  }).join('');

  return `<div class="seguimiento__stepper">${pasos}</div>`;
}

function renderPedidoCard(pedido) {
  const total = (pedido.items || []).reduce((suma, item) => suma + Number(item.PrecioAplicado), 0);
  const fecha = pedido.FechaCreacion ? new Date(pedido.FechaCreacion).toLocaleDateString('es-CR') : '';

  return `
    <div class="pedido-card">
      <div class="pedido-card__cabeza">
        <span class="pedido-card__codigo">${escaparTexto(pedido.CodigoSeguimiento)}</span>
        ${badgeEstadoPedido(pedido.Estado)}
      </div>
      <p class="pedido-card__fecha">${fecha}</p>
      ${
        textoUbicacionPedido(pedido)
          ? `<p class="pedido-card__ubicacion"><i class="fa-solid fa-location-dot"></i> ${escaparTexto(textoUbicacionPedido(pedido))}${pedido.OtrasSenas ? ' · ' + escaparTexto(pedido.OtrasSenas) : ''}</p>`
          : ''
      }
      ${construirStepperPedido(pedido.Estado)}
      <ul class="pedido-card__items">
        ${(pedido.items || [])
          .map(
            (item) =>
              `<li><span>${escaparTexto(item.Marca)} ${escaparTexto(item.Modelo)} (${escaparTexto(item.Placa)}) · ${escaparTexto(item.NombreServicio)}</span><span>₡${Number(item.PrecioAplicado).toLocaleString('es-CR')}</span></li>`
          )
          .join('')}
      </ul>
      <p class="pedido-card__total">Total: ₡${total.toLocaleString('es-CR')}</p>
      ${
        // Pasarela de pagos (ver pagos.js): se paga cuando el servicio ya esta hecho.
        pedido.Estado === 'Servicio hecho'
          ? `<button type="button" class="btn btn--primario btn--ancho pedido-card__pagar" data-pagar-codigo="${escaparTexto(pedido.CodigoSeguimiento).replace(/"/g, '&quot;')}" data-pagar-total="${total}"><i class="fa-solid fa-credit-card"></i> Pagar ₡${total.toLocaleString('es-CR')}</button>`
          : ''
      }
    </div>
  `;
}

async function prepararSeguimiento() {
  const bloqueMios = document.getElementById('seguimientoMios');
  const resultado = document.getElementById('seguimientoResultado');
  resultado.classList.add('oculto');
  resultado.innerHTML = '';
  document.getElementById('errorSeguimientoBuscador').textContent = '';

  if (clienteSesion) {
    bloqueMios.classList.remove('oculto');
    await cargarPedidosMios();
  } else {
    bloqueMios.classList.add('oculto');
  }

  // Si venimos justo de enviar una cotizacion, buscala de una vez.
  if (ultimoCodigoGenerado) {
    document.getElementById('seguimientoCodigoInput').value = ultimoCodigoGenerado;
    ultimoCodigoGenerado = '';
    buscarPedidoPorCodigo();
  }
}

async function cargarPedidosMios() {
  const contenedor = document.getElementById('pedidosMiosLista');
  contenedor.innerHTML = '<p class="estado-carga">Cargando...</p>';

  try {
    const respuesta = await fetch(`${API_BASE}/pedidos/mis`, {
      headers: { Authorization: `Bearer ${obtenerTokenCliente()}` },
    });
    if (respuesta.status === 401) {
      cerrarSesionCliente();
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo cargar tus pedidos');

    const pedidos = await respuesta.json();
    contenedor.innerHTML = pedidos.length ? pedidos.map(renderPedidoCard).join('') : '<p class="estado-vacio">Aún no tienes cotizaciones. ¡Arma la primera cuando quieras!</p>';
  } catch (error) {
    contenedor.innerHTML = '<p class="estado-error">No pudimos cargar tus cotizaciones en este momento. Recarga la página en unos segundos.</p>';
    console.error(error);
  }
}

async function buscarPedidoPorCodigo() {
  const errorEl = document.getElementById('errorSeguimientoBuscador');
  const resultado = document.getElementById('seguimientoResultado');
  errorEl.textContent = '';

  const codigo = document.getElementById('seguimientoCodigoInput').value.trim();
  if (!codigo) {
    errorEl.textContent = 'Escribe el código de seguimiento que recibiste al enviar tu cotización (por ejemplo AS-4F2K).';
    return;
  }

  try {
    const respuesta = await fetch(`${API_BASE}/pedidos/rastrear/${encodeURIComponent(codigo)}`);
    const datos = await respuesta.json();

    if (respuesta.status === 400 || respuesta.status === 404) {
      resultado.classList.add('oculto');
      errorEl.textContent = (datos.campos && datos.campos.codigo) || datos.mensaje || 'No encontramos esa cotización.';
      return;
    }
    if (!respuesta.ok) throw new Error('No se pudo buscar la cotizacion');

    resultado.innerHTML = renderPedidoCard(datos);
    resultado.classList.remove('oculto');
  } catch (error) {
    errorEl.textContent = 'No pudimos buscar esa cotización por un problema de conexión. Tus datos siguen aquí: inténtalo otra vez en unos segundos.';
    console.error(error);
  }
}

function inicializarSeguimiento() {
  document.getElementById('btnBuscarSeguimiento').addEventListener('click', buscarPedidoPorCodigo);
}
