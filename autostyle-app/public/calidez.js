/* ==========================================================
   AutoStyle Detailing - CALIDEZ E INCLUSION (capa de interfaz)
   ----------------------------------------------------------
   Mejoras que se suman a scripts.js sin cambiar su logica:
     1) Panel de accesibilidad: modo claro, letra grande, menos movimiento.
     2) Al cambiar de pantalla: el foco pasa al titulo y se actualiza el titulo
        de la pestana (teclado y lectores de pantalla no se pierden).
     3) Los errores se anuncian solos y quedan ligados a su campo.
     4) Saludo de bienvenida para quien ya inicio sesion.
     5) Aviso amable si se corta el internet (y otro cuando vuelve).
   ========================================================== */
(function () {
  'use strict';

  const $ = (selector, raiz = document) => raiz.querySelector(selector);
  const $$ = (selector, raiz = document) => Array.from(raiz.querySelectorAll(selector));
  const raiz = document.documentElement;
  const MARCA = 'AutoStyle Detailing';

  /* ---------- 1) preferencias de accesibilidad ---------- */

  const LLAVE_PREFS = 'autostyle_preferencias_ui';
  let prefs = {};
  try {
    prefs = JSON.parse(localStorage.getItem(LLAVE_PREFS)) || {};
  } catch (error) {
    prefs = {};
  }

  function aplicarPrefs() {
    raiz.dataset.tema = prefs.claro ? 'claro' : 'oscuro';
    raiz.dataset.letra = prefs.grande ? 'grande' : 'normal';
    raiz.dataset.movimiento = prefs.sinMovimiento ? 'reducido' : 'normal';
  }

  function guardarPrefs() {
    try {
      localStorage.setItem(LLAVE_PREFS, JSON.stringify(prefs));
    } catch (error) {
      /* sin almacenamiento: las preferencias duran solo esta visita */
    }
  }

  aplicarPrefs();

  const OPCIONES = [
    { llave: 'claro', titulo: 'Modo claro', detalle: 'Fondo claro, mejor con mucha luz' },
    { llave: 'grande', titulo: 'Letra más grande', detalle: 'Textos y botones más fáciles de leer' },
    { llave: 'sinMovimiento', titulo: 'Menos movimiento', detalle: 'Sin animaciones ni transiciones' },
  ];

  function crearPanelAccesibilidad() {
    const acciones = $('.header__acciones');
    const encabezado = $('#header');
    if (!acciones || !encabezado) return;

    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'header__cuenta header__accesibilidad';
    boton.id = 'btnAccesibilidad';
    boton.setAttribute('aria-label', 'Opciones de accesibilidad');
    boton.setAttribute('aria-expanded', 'false');
    boton.setAttribute('aria-controls', 'panelAccesibilidad');
    boton.innerHTML = '<i class="fa-solid fa-universal-access" aria-hidden="true"></i>';
    acciones.insertBefore(boton, acciones.firstChild);

    const panel = document.createElement('div');
    panel.id = 'panelAccesibilidad';
    panel.className = 'accesibilidad__panel oculto';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Opciones de accesibilidad');
    panel.innerHTML =
      '<p class="accesibilidad__titulo">Hazlo cómodo para ti</p>' +
      '<p class="accesibilidad__ayuda">Elige lo que te sirva; lo recordamos para tu próxima visita.</p>' +
      OPCIONES.map(
        (o) =>
          `<button type="button" role="switch" class="accesibilidad__fila" data-pref="${o.llave}" aria-checked="${Boolean(prefs[o.llave])}">` +
          `<span><strong>${o.titulo}</strong><small>${o.detalle}</small></span>` +
          '<span class="accesibilidad__interruptor" aria-hidden="true"></span></button>'
      ).join('');
    encabezado.appendChild(panel);

    function cerrar(devolverFoco) {
      panel.classList.add('oculto');
      boton.setAttribute('aria-expanded', 'false');
      if (devolverFoco) boton.focus();
    }

    boton.addEventListener('click', () => {
      const abrir = panel.classList.contains('oculto');
      panel.classList.toggle('oculto', !abrir);
      boton.setAttribute('aria-expanded', String(abrir));
      if (abrir) $('.accesibilidad__fila', panel).focus();
    });

    panel.addEventListener('click', (evento) => {
      const fila = evento.target.closest('[data-pref]');
      if (!fila) return;
      const llave = fila.dataset.pref;
      prefs[llave] = !prefs[llave];
      fila.setAttribute('aria-checked', String(Boolean(prefs[llave])));
      aplicarPrefs();
      guardarPrefs();
    });

    document.addEventListener('keydown', (evento) => {
      if (evento.key === 'Escape' && !panel.classList.contains('oculto')) cerrar(true);
    });
    document.addEventListener('click', (evento) => {
      if (panel.classList.contains('oculto')) return;
      if (!panel.contains(evento.target) && !boton.contains(evento.target)) cerrar(false);
    });
  }

  /* ---------- 2) cambio de pantalla: foco, titulo de la pestana, aria-current ---------- */

  let primeraPantalla = true;

  function tituloDe(pantalla) {
    const encabezado = $('h1, h2, h3, .login-publico__logo', pantalla);
    return encabezado ? encabezado.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function alEntrarAPantalla(pantalla) {
    const esLaPrimera = primeraPantalla;
    primeraPantalla = false;

    // scripts.js ya agrego la clase y pudo llenar el titulo; se espera a que termine.
    setTimeout(() => {
      const titulo = tituloDe(pantalla);
      document.title = titulo && !pantalla.matches('#pantalla-inicio, #pantalla-login') ? `${titulo} | ${MARCA}` : `${MARCA} | Detallado y Decoración de Autos`;

      $$('.nav__enlace, .tab-inferior__item').forEach((enlace) => {
        if (enlace.classList.contains('activo')) enlace.setAttribute('aria-current', 'page');
        else enlace.removeAttribute('aria-current');
      });

      if (esLaPrimera) return; // al abrir el sitio no se roba el foco
      const dentro = document.activeElement && pantalla.contains(document.activeElement) && document.activeElement !== pantalla;
      if (dentro) return; // si scripts.js ya puso el cursor en un campo, se respeta
      const encabezado = $('h1, h2, h3, .login-publico__logo', pantalla);
      if (!encabezado) return;
      encabezado.setAttribute('tabindex', '-1');
      encabezado.focus({ preventScroll: true });
    }, 0);
  }

  function vigilarPantallas() {
    const observador = new MutationObserver((registros) => {
      registros.forEach((registro) => {
        const pantalla = registro.target;
        const antes = registro.oldValue || '';
        if (pantalla.classList.contains('pantalla--activa') && !antes.includes('pantalla--activa')) alEntrarAPantalla(pantalla);
      });
    });
    $$('.pantalla').forEach((pantalla) => observador.observe(pantalla, { attributes: true, attributeFilter: ['class'], attributeOldValue: true }));
  }

  /* ---------- 3) errores anunciados y ligados a su campo ---------- */

  function conectarMensajes() {
    $$('.campo__error').forEach((mensaje, indice) => {
      if (!mensaje.id) mensaje.id = `mensaje-auto-${indice}`;
      mensaje.setAttribute('role', 'alert');

      const campo = mensaje.closest('.campo');
      const entrada = campo ? $('input, select, textarea', campo) : null;
      if (!entrada) return;

      const ids = (entrada.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
      if (!ids.includes(mensaje.id)) ids.push(mensaje.id);
      entrada.setAttribute('aria-describedby', ids.join(' '));

      const sincronizar = () => {
        if (mensaje.textContent.trim()) entrada.setAttribute('aria-invalid', 'true');
        else entrada.removeAttribute('aria-invalid');
      };
      new MutationObserver(sincronizar).observe(mensaje, { childList: true, characterData: true, subtree: true });
      sincronizar();
    });

    $$('.campo__coincide, .campo__exito').forEach((mensaje) => mensaje.setAttribute('aria-live', 'polite'));
  }

  /* ---------- pestañas: estado para lectores de pantalla y flechas del teclado ---------- */

  function conectarPestanas() {
    const pestanasCuenta = $$('.cuenta__tab');
    const sincronizar = () => pestanasCuenta.forEach((tab) => tab.setAttribute('aria-pressed', String(tab.classList.contains('cuenta__tab--activa'))));
    pestanasCuenta.forEach((tab) => new MutationObserver(sincronizar).observe(tab, { attributes: true, attributeFilter: ['class'] }));
    sincronizar();

    // Flechas izquierda/derecha entre las pestañas de método de pago.
    document.addEventListener('keydown', (evento) => {
      if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return;
      const actual = evento.target.closest && evento.target.closest('[role="tab"]');
      if (!actual) return;
      const hermanas = $$('[role="tab"]', actual.parentElement);
      const siguiente = hermanas[(hermanas.indexOf(actual) + (evento.key === 'ArrowRight' ? 1 : -1) + hermanas.length) % hermanas.length];
      evento.preventDefault();
      siguiente.focus();
      siguiente.click();
    });
  }

  function conectarMenu() {
    const boton = $('#navToggle');
    if (!boton) return;
    const sincronizar = () => boton.setAttribute('aria-label', boton.getAttribute('aria-expanded') === 'true' ? 'Cerrar menú' : 'Abrir menú');
    new MutationObserver(sincronizar).observe(boton, { attributes: true, attributeFilter: ['aria-expanded'] });
    sincronizar();
  }

  /* ---------- 4) saludo de bienvenida ---------- */

  function conectarSaludo() {
    const hero = $('#pantalla-inicio .hero');
    const nombreEl = $('#cuentaNombreCliente');
    const sesionEl = $('#cuentaLogueada');
    if (!hero || !nombreEl || !sesionEl) return;

    let saludo = $('#saludoInicio');
    if (!saludo) {
      saludo = document.createElement('p');
      saludo.id = 'saludoInicio';
      saludo.className = 'hero__saludo oculto';
      hero.insertBefore(saludo, hero.firstChild);
    }

    const actualizar = () => {
      const nombre = nombreEl.textContent.trim().split(/\s+/)[0];
      const conSesion = !sesionEl.classList.contains('oculto') && nombre;
      saludo.classList.toggle('oculto', !conSesion);
      if (conSesion) saludo.textContent = `¡Hola, ${nombre}! Qué gusto verte de nuevo.`;
    };
    new MutationObserver(actualizar).observe(nombreEl, { childList: true, characterData: true, subtree: true });
    new MutationObserver(actualizar).observe(sesionEl, { attributes: true, attributeFilter: ['class'] });
    actualizar();
  }

  /* ---------- 5) aviso amable de conexion ---------- */

  let avisoRed = null;
  let temporizadorAviso = null;

  function mostrarAvisoRed(texto, bueno) {
    if (!avisoRed) {
      avisoRed = document.createElement('div');
      avisoRed.className = 'aviso-red';
      avisoRed.setAttribute('role', 'status');
      document.body.appendChild(avisoRed);
    }
    clearTimeout(temporizadorAviso);
    avisoRed.textContent = texto;
    avisoRed.classList.toggle('aviso-red--ok', Boolean(bueno));
    avisoRed.classList.remove('oculto');
    if (bueno) temporizadorAviso = setTimeout(() => avisoRed.classList.add('oculto'), 4000);
  }

  window.addEventListener('offline', () => mostrarAvisoRed('Parece que se cortó tu internet. Tranquilo: lo que escribiste sigue aquí y puedes continuar cuando vuelva.', false));
  window.addEventListener('online', () => mostrarAvisoRed('¡Listo, volvió tu conexión!', true));

  /* ---------- "Saltar al contenido" sin tocar el # de la direccion (el sitio navega con ese #) ---------- */

  function conectarSaltar() {
    const enlace = $('.saltar');
    if (!enlace) return;
    enlace.addEventListener('click', (evento) => {
      evento.preventDefault();
      const pantalla = $('.pantalla.pantalla--activa');
      const destino = (pantalla && $('h1, h2, h3, .login-publico__logo', pantalla)) || $('#pantallas');
      destino.setAttribute('tabindex', '-1');
      destino.focus({ preventScroll: true });
    });
  }

  /* ---------- arranque ---------- */

  function arrancar() {
    crearPanelAccesibilidad();
    vigilarPantallas();
    conectarMensajes();
    conectarPestanas();
    conectarMenu();
    conectarSaludo();
    conectarSaltar();
    const activa = $('.pantalla.pantalla--activa');
    if (activa) alEntrarAPantalla(activa);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
  else arrancar();
})();
