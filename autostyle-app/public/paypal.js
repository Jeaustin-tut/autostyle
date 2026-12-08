/* ==========================================================
   AutoStyle Detailing - PAGAR CON PAYPAL (capa de interfaz)
   ----------------------------------------------------------
   Va dentro de la pantalla de pago (index.html, #pantalla-pago, pestana PayPal).

   IDA:  el boton "Pagar con PayPal" llama a POST /api/pagos/paypal/iniciar;
         el servidor crea la orden en PayPal y devuelve la direccion de PayPal;
         el navegador SALE del sitio hacia esa direccion (window.location).
   VUELTA: al terminar (o cancelar), PayPal regresa al cliente al servidor, que cobra
         la orden y redirige a   /?paypal=ok|cancelado|rechazado|pendiente|error&ref=...
         Aqui se lee eso, se le pide a GET /api/pagos/paypal/estado el estado
         VERDADERO (la direccion del navegador no es prueba de nada) y se muestra
         el comprobante en la misma pantalla de pago.

   Igual que el resto del sitio, aqui NO hay reglas de negocio: el monto lo calcula
   el servidor (aqui solo se muestra un estimado en dolares con el tipo de cambio
   del BCCR) y quien cobra es PayPal. Nada de la cuenta de PayPal pasa por AutoStyle.

   Usa API_BASE, mostrarPantalla y escaparTexto de scripts.js y window.PagosUI de pagos.js.
   ========================================================== */
(function () {
  const boton = document.getElementById('btnPagarPaypal');
  if (!boton) return;

  const el = (id) => document.getElementById(id);
  const textoBotonOriginal = boton.innerHTML;
  let contexto = null; // { codigo, total } del pedido que se esta pagando
  let tipoCambio = null; // { venta, origen }
  let enviando = false;

  const dolares = (valor) => `US$${Number(valor).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  /* ---------- conversion estimada (solo informativa) ---------- */

  function pintarConversion() {
    if (!contexto) return;
    el('ppColones').textContent = window.PagosUI.colones(contexto.total);
    if (tipoCambio) {
      el('ppTipoCambio').textContent = `₡${Number(tipoCambio.venta).toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      el('ppUsd').textContent = dolares(Math.round((contexto.total / tipoCambio.venta) * 100) / 100);
    } else {
      el('ppTipoCambio').textContent = '—';
      el('ppUsd').textContent = 'Se calcula al pagar';
    }
  }

  async function cargarTipoCambio() {
    try {
      const respuesta = await fetch(`${API_BASE}/tipo-cambio`);
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      const dato = await respuesta.json();
      if (dato.venta > 0) tipoCambio = { venta: dato.venta, origen: dato.origen };
    } catch (error) {
      tipoCambio = null;
    }
    pintarConversion();
  }

  document.addEventListener('pago:abierto', (evento) => {
    contexto = evento.detail;
    el('errorPagoPaypal').textContent = '';
    restablecerBoton();
    pintarConversion();
    cargarTipoCambio();
  });

  /* ---------- IDA: salir hacia PayPal ---------- */

  function restablecerBoton() {
    enviando = false;
    boton.disabled = false;
    boton.innerHTML = textoBotonOriginal;
  }

  async function irAPayPal() {
    if (enviando || !contexto) return;
    enviando = true;
    el('errorPagoPaypal').textContent = '';
    boton.disabled = true;
    boton.textContent = 'Conectando con PayPal...';

    try {
      const respuesta = await fetch(`${API_BASE}/pagos/paypal/iniciar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo: contexto.codigo }),
      });
      const cuerpo = await respuesta.json().catch(() => ({}));

      if (respuesta.ok && cuerpo.urlPayPal) {
        boton.textContent = 'Llevándote a PayPal...';
        window.location.assign(cuerpo.urlPayPal); // el navegador sale del sitio hacia PayPal
        return; // el boton queda bloqueado mientras el navegador cambia de pagina
      }
      const detalle = Object.values(cuerpo.campos || {}).join(' ');
      el('errorPagoPaypal').textContent = detalle || cuerpo.mensaje || 'No pudimos llevarte a PayPal esta vez. Inténtalo de nuevo en unos segundos o elige otro método de pago.';
    } catch (error) {
      console.error('Error al iniciar PayPal:', error.name);
      el('errorPagoPaypal').textContent = 'No pudimos conectarnos. Revisa tu internet e inténtalo de nuevo; no se te ha cobrado nada.';
    }
    restablecerBoton();
  }

  boton.addEventListener('click', irAPayPal);

  // Si la persona usa el boton "atras" del navegador desde PayPal, la pagina vuelve desde la memoria con el boton bloqueado.
  window.addEventListener('pageshow', (evento) => {
    if (evento.persisted) restablecerBoton();
  });

  /* ---------- VUELTA: PayPal regreso al cliente ---------- */

  function comprobanteAprobado(estado) {
    const filas = [
      ['Referencia', estado.referencia],
      ['Pagado con', 'PayPal'],
      ['Monto del pedido', window.PagosUI.colones(estado.montoColones)],
      ['Cobrado por PayPal', dolares(estado.montoUsd)],
      ['Tipo de cambio', estado.tipoCambio ? `₡${Number(estado.tipoCambio).toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} por dólar` : ''],
      ['Fecha', estado.fecha ? new Date(estado.fecha).toLocaleString('es-CR') : ''],
    ];
    return filas.filter(([, valor]) => valor);
  }

  function pintarResultado(estado, resultadoUrl) {
    const UI = window.PagosUI;

    if (estado.estado === 'Aprobada') {
      UI.mostrarResultado({
        aprobado: true,
        titulo: '¡Pago aprobado!',
        mensaje: 'Gracias por confiar en AutoStyle. Tu pago con PayPal se recibió y tu cotización quedó como Pagada.',
        comprobante: comprobanteAprobado(estado),
      });
      return;
    }

    if (estado.estado === 'Cancelada') {
      UI.mostrarResultado({
        aprobado: false,
        titulo: 'Pago cancelado',
        mensaje: 'Cancelaste el pago en PayPal. No se te cobró nada.',
        comprobante: [],
      });
      UI.seleccionarMetodo('paypal');
      return;
    }

    if (estado.estado === 'Fallida') {
      UI.mostrarResultado({
        aprobado: false,
        titulo: 'Pago rechazado',
        mensaje: 'PayPal no pudo completar el pago. No se te cobró nada. Puedes intentar de nuevo o usar otro método.',
        comprobante: [],
      });
      UI.seleccionarMetodo('paypal');
      return;
    }

    // "Creada": PayPal todavia no nos confirma el cobro (por ejemplo, se cayo la conexion al cobrar).
    UI.mostrarResultado({
      aprobado: false,
      titulo: 'Estamos confirmando tu pago',
      mensaje:
        resultadoUrl === 'error'
          ? 'No pudimos confirmar tu pago con PayPal todavía. Si se te cobró, no vuelvas a pagar: revisa el seguimiento en unos minutos.'
          : 'PayPal todavía no nos confirma el pago. Revisa el seguimiento en unos minutos; si se te cobró, no vuelvas a pagar.',
      comprobante: [],
    });
    el('btnPagoReintentar').classList.add('oculto');
  }

  async function procesarRegreso() {
    const parametros = new URLSearchParams(window.location.search);
    const resultadoUrl = parametros.get('paypal');
    if (!resultadoUrl) return;

    const ref = parametros.get('ref') || '';
    // Se limpia la direccion para que recargar la pagina no repita este proceso.
    window.history.replaceState({ pantalla: 'pago' }, '', `${window.location.pathname}#pago`);
    if (!/^[a-f0-9]{32}$/.test(ref)) return;

    try {
      const respuesta = await fetch(`${API_BASE}/pagos/paypal/estado?ref=${ref}`);
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      const estado = await respuesta.json();

      window.PagosUI.fijarContexto(estado.codigo, estado.montoColones);
      mostrarPantalla('pago', { empujarHistorial: false });
      pintarResultado(estado, resultadoUrl);
    } catch (error) {
      console.error('No se pudo leer el estado del pago de PayPal:', error.message);
    }
  }

  function arrancar() {
    // El inicio del sitio (scripts.js) ya corrio: ahora se muestra la pantalla de pago encima.
    setTimeout(procesarRegreso, 0);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
  else arrancar();
})();
