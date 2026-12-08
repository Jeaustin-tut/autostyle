/* ==========================================================
   AutoStyle Detailing - TIPO DE CAMBIO EN EL CARRITO (capa de interfaz)
   ----------------------------------------------------------
   Debajo del total del carrito del cotizador (index.html, #tipoCambio)
   se muestra el tipo de cambio del dolar con respecto al colon
   (compra y venta) que da el Banco Central de Costa Rica, mas el total
   del carrito convertido a dolares como referencia.

   El navegador NO le habla al BCCR: le pregunta a GET /api/tipo-cambio
   (Node, que usa el token secreto y guarda el valor unas horas).
   El campo "origen" de la respuesta dice si el dato es fresco:
     bccr        -> consulta real al BCCR
     guardado    -> el BCCR no respondio; ultimo valor real guardado
     referencia  -> todavia no hay consulta real; valor de ejemplo
   Solo es informativo: los precios, el total y el cobro siguen en colones.

   Usa API_BASE y la variable carrito de scripts.js (se carga antes).
   ========================================================== */
(function () {
  const bloque = document.getElementById('tipoCambio');
  const totalColonesEl = document.getElementById('carritoTotal');
  if (!bloque || !totalColonesEl) return;

  const el = (id) => document.getElementById(id);
  let tipoCambio = null; // { compra, venta, fecha, origen }

  const colones = (valor) => `₡${Number(valor).toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const dolares = (valor) => `US$${Number(valor).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  function fechaLarga(iso) {
    const [anio, mes, dia] = String(iso).split('-').map(Number);
    if (!anio || !mes || !dia) return iso;
    return new Date(anio, mes - 1, dia).toLocaleDateString('es-CR', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function totalCarritoColones() {
    try {
      return carrito.reduce((suma, entrada) => suma + entrada.servicios.reduce((s, servicio) => s + Number(servicio.Precio), 0), 0);
    } catch (error) {
      return 0;
    }
  }

  function pintarTotalDolares() {
    const usd = el('tcTotalUsd');
    if (!tipoCambio) {
      usd.textContent = '—';
      return;
    }
    usd.textContent = dolares(totalCarritoColones() / tipoCambio.venta);
  }

  function mostrarAviso(texto) {
    const aviso = el('tcAviso');
    aviso.textContent = texto || '';
    aviso.classList.toggle('oculto', !texto);
  }

  function pintar() {
    el('tcCompra').textContent = colones(tipoCambio.compra);
    el('tcVenta').textContent = colones(tipoCambio.venta);

    if (tipoCambio.origen === 'bccr') {
      el('tcFecha').textContent = `Fuente: Banco Central de Costa Rica · ${fechaLarga(tipoCambio.fecha)}`;
      mostrarAviso('');
    } else if (tipoCambio.origen === 'guardado') {
      el('tcFecha').textContent = `Último dato del Banco Central: ${fechaLarga(tipoCambio.fecha)}`;
      mostrarAviso('No pudimos actualizar el tipo de cambio ahora; se muestra el último valor guardado.');
    } else {
      el('tcFecha').textContent = 'Valor de referencia';
      mostrarAviso('Todavía no se ha podido consultar al Banco Central, así que este valor es solo de referencia y no es el del día.');
    }
    pintarTotalDolares();
  }

  function pintarNoDisponible() {
    tipoCambio = null;
    el('tcCompra').textContent = '—';
    el('tcVenta').textContent = '—';
    el('tcFecha').textContent = 'No pudimos consultar el tipo de cambio en este momento.';
    mostrarAviso('');
    pintarTotalDolares();
  }

  async function cargar() {
    try {
      const respuesta = await fetch(`${API_BASE}/tipo-cambio`);
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      const dato = await respuesta.json();
      if (!(dato.compra > 0) || !(dato.venta > 0)) throw new Error('Respuesta sin tipo de cambio');
      tipoCambio = dato;
      pintar();
    } catch (error) {
      console.error('Tipo de cambio:', error);
      pintarNoDisponible();
    }
  }

  // Cada vez que scripts.js redibuja el carrito cambia el texto del total: ahi se recalcula el total en dolares.
  new MutationObserver(pintarTotalDolares).observe(totalColonesEl, { childList: true, characterData: true, subtree: true });

  cargar();
})();
