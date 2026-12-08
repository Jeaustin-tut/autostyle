/* ==========================================================
   AutoStyle Detailing - PASARELA DE PAGOS (capa de interfaz)
   ----------------------------------------------------------
   Pantalla #pantalla-pago (ver index.html). El cliente llega aqui con
   el boton "Pagar" de un pedido que ya tiene el servicio hecho
   (ver renderPedidoCard en scripts.js) y elige:
     1) TARJETA: numero, vencimiento y CVV. Los datos viajan al backend
        (POST /api/pagos/tarjeta) y este los manda al API del banco.
        VISA empieza con 4 (16 digitos), MASTERCARD con 5 (16) y
        AMERICAN EXPRESS con 3 (15).
     2) SINPE MOVIL: el telefono de quien esta pagando
        (POST /api/pagos/sinpe).

   Igual que el resto del sitio, aqui NO hay reglas de negocio: esta
   pantalla solo ayuda a escribir (separa el numero en grupos, detecta
   la marca, limita el largo) y pinta lo que contesta el servidor. Quien
   valida de verdad y decide si el pago se aprueba son el backend y el
   banco. Nada de la tarjeta se guarda en el navegador.

   Usa cosas de scripts.js (se carga antes): API_BASE, mostrarPantalla,
   escaparTexto, CARGADORES_PANTALLA y ultimoCodigoGenerado.
   ========================================================== */
(function () {
  const MARCAS = [
    { nombre: 'VISA', prefijo: '4', largo: 16, cvv: 3, grupos: [4, 4, 4, 4] },
    { nombre: 'MASTERCARD', prefijo: '5', largo: 16, cvv: 3, grupos: [4, 4, 4, 4] },
    { nombre: 'AMERICAN EXPRESS', prefijo: '3', largo: 15, cvv: 4, grupos: [4, 6, 5] },
  ];
  const LARGO_POR_DEFECTO = 16;

  let contexto = null; // { codigo, total } del pedido que se esta pagando
  let metodoActual = 'tarjeta';
  let enviando = false;

  const el = (id) => document.getElementById(id);
  const colones = (valor) => `₡${Number(valor).toLocaleString('es-CR')}`;

  /* ---------- ayudas para escribir ---------- */

  function marcaDe(digitos) {
    return MARCAS.find((m) => digitos.startsWith(m.prefijo)) || null;
  }

  function agrupar(digitos, grupos) {
    const partes = [];
    let desde = 0;
    for (const largo of grupos) {
      if (desde >= digitos.length) break;
      partes.push(digitos.slice(desde, desde + largo));
      desde += largo;
    }
    return partes.join(' ');
  }

  function alEscribirNumero() {
    const input = el('pagoNumero');
    let digitos = input.value.replace(/\D/g, '');
    const marca = marcaDe(digitos);
    digitos = digitos.slice(0, marca ? marca.largo : LARGO_POR_DEFECTO);

    input.value = agrupar(digitos, marca ? marca.grupos : [4, 4, 4, 4]);
    input.maxLength = (marca ? marca.largo : LARGO_POR_DEFECTO) + (marca ? marca.grupos.length - 1 : 3);

    const etiqueta = el('pagoMarca');
    if (marca) {
      etiqueta.textContent = marca.nombre;
      etiqueta.className = 'pago__marca pago__marca--ok';
    } else if (digitos.length > 0) {
      etiqueta.textContent = 'Marca no aceptada';
      etiqueta.className = 'pago__marca pago__marca--mala';
    } else {
      etiqueta.textContent = '';
      etiqueta.className = 'pago__marca';
    }

    // El CVV de AMERICAN EXPRESS tiene 4 digitos; el de las demas, 3.
    const cvv = el('pagoCvv');
    const largoCvv = marca ? marca.cvv : 4;
    cvv.maxLength = largoCvv;
    cvv.placeholder = marca ? (marca.cvv === 4 ? '1234' : '123') : '123';
    cvv.value = cvv.value.replace(/\D/g, '').slice(0, largoCvv);
  }

  function alEscribirVencimiento() {
    const input = el('pagoVencimiento');
    const digitos = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = digitos.length > 2 ? `${digitos.slice(0, 2)}/${digitos.slice(2)}` : digitos;
  }

  function alEscribirCvv() {
    const input = el('pagoCvv');
    input.value = input.value.replace(/\D/g, '').slice(0, input.maxLength || 4);
  }

  function alEscribirTelefono() {
    const input = el('pagoTelefono');
    input.value = input.value.replace(/[^\d+\-\s]/g, '').slice(0, 16);
  }

  /* ---------- mensajes de error ---------- */

  const ERROR_POR_CAMPO = {
    numero: 'errorPagoNumero',
    vencimiento: 'errorPagoVencimiento',
    cvv: 'errorPagoCvv',
    telefono: 'errorPagoTelefono',
  };

  function limpiarErrores() {
    ['errorPagoNumero', 'errorPagoVencimiento', 'errorPagoCvv', 'errorPagoTarjeta', 'errorPagoTelefono', 'errorPagoSinpe', 'errorPagoPaypal'].forEach((id) => {
      el(id).textContent = '';
    });
    document.querySelectorAll('#pantalla-pago .campo input').forEach((i) => i.classList.remove('campo--error'));
  }

  function mostrarErrores(campos, mensajeGeneral, idErrorGeneral) {
    let huboCampo = false;
    Object.entries(campos || {}).forEach(([campo, mensaje]) => {
      const idError = ERROR_POR_CAMPO[campo];
      if (!idError) return;
      el(idError).textContent = mensaje;
      const input = el(idError).previousElementSibling;
      if (input) input.classList.add('campo--error');
      huboCampo = true;
    });
    // Errores sin campo propio (monto, codigo...) o un mensaje general: van abajo del formulario.
    const otros = Object.entries(campos || {}).filter(([campo]) => !ERROR_POR_CAMPO[campo]).map(([, mensaje]) => mensaje);
    if (otros.length > 0) el(idErrorGeneral).textContent = otros.join(' ');
    else if (!huboCampo && mensajeGeneral) el(idErrorGeneral).textContent = mensajeGeneral;
  }

  /* ---------- pantalla ---------- */

  function seleccionarMetodo(metodo) {
    metodoActual = metodo;
    document.querySelectorAll('#pantalla-pago [data-pago-metodo]').forEach((boton) => {
      const activo = boton.dataset.pagoMetodo === metodo;
      boton.classList.toggle('pago__metodo--activo', activo);
      boton.setAttribute('aria-selected', activo ? 'true' : 'false');
    });
    el('formPagoTarjeta').classList.toggle('oculto', metodo !== 'tarjeta');
    el('formPagoSinpe').classList.toggle('oculto', metodo !== 'sinpe');
    el('panelPagoPaypal').classList.toggle('oculto', metodo !== 'paypal');
    limpiarErrores();
  }

  function vaciarDatos() {
    ['pagoNumero', 'pagoVencimiento', 'pagoCvv', 'pagoTelefono'].forEach((id) => { el(id).value = ''; });
    alEscribirNumero();
  }

  function mostrarFormulario() {
    el('pagoResultado').classList.add('oculto');
    el('pagoFormulario').classList.remove('oculto');
  }

  // Fija el pedido que se esta pagando y avisa (evento "pago:abierto") a paypal.js, que muestra la conversion a dolares.
  function fijarContexto(codigo, total) {
    contexto = { codigo, total };
    el('pagoCodigo').textContent = codigo;
    el('pagoTotal').textContent = colones(total);
    el('btnPagarTarjeta').innerHTML = `<i class="fa-solid fa-lock"></i> Pagar ${colones(total)} con tarjeta`;
    el('btnPagarSinpe').innerHTML = `<i class="fa-solid fa-mobile-screen-button"></i> Pagar ${colones(total)} con SINPE Móvil`;
    document.dispatchEvent(new CustomEvent('pago:abierto', { detail: { codigo, total } }));
  }

  function abrirPago(codigo, total) {
    fijarContexto(codigo, total);
    vaciarDatos();
    seleccionarMetodo('tarjeta');
    mostrarFormulario();
    mostrarPantalla('pago');
  }

  function mostrarResultado({ aprobado, titulo, mensaje, comprobante }) {
    el('pagoFormulario').classList.add('oculto');
    const resultado = el('pagoResultado');
    resultado.classList.remove('oculto');
    resultado.classList.toggle('pago__resultado--rechazado', !aprobado);

    const icono = el('pagoResultadoIcono');
    icono.className = aprobado ? 'fa-solid fa-circle-check' : 'fa-solid fa-circle-xmark';
    el('pagoResultadoTitulo').textContent = titulo;
    el('pagoResultadoMensaje').textContent = mensaje;

    const lista = el('pagoComprobante');
    if (comprobante && comprobante.length > 0) {
      lista.innerHTML = comprobante
        .map(([clave, valor]) => `<div><dt>${escaparTexto(clave)}</dt><dd>${escaparTexto(valor)}</dd></div>`)
        .join('');
      lista.classList.remove('oculto');
    } else {
      lista.innerHTML = '';
      lista.classList.add('oculto');
    }

    el('btnPagoReintentar').classList.toggle('oculto', aprobado);
    el('btnPagoVerSeguimiento').className = aprobado ? 'btn btn--primario' : 'btn btn--secundario';
  }

  function mostrarAprobado(cuerpo) {
    const pago = cuerpo.pago || {};
    const medio = pago.marca ? `${pago.marca} ****${pago.ultimos4}` : `SINPE Móvil ****${pago.ultimos4}`;
    mostrarResultado({
      aprobado: true,
      titulo: '¡Pago aprobado!',
      mensaje: 'Gracias por confiar en AutoStyle. Tu cotización quedó como Pagada.',
      comprobante: [
        ['Referencia', pago.referencia],
        ['Pagado con', medio],
        ['Monto', colones(pago.monto)],
        ['Fecha', pago.fecha ? new Date(pago.fecha).toLocaleString('es-CR') : ''],
      ],
    });
  }

  function mostrarRechazado(cuerpo) {
    mostrarResultado({
      aprobado: false,
      titulo: 'Pago rechazado',
      mensaje: `${cuerpo.mensaje || 'El banco no aprobó el pago.'} No se te cobró nada.`,
      comprobante: cuerpo.referencia ? [['Referencia', cuerpo.referencia]] : [],
    });
  }

  /* ---------- enviar al servidor ---------- */

  async function enviarPago(metodo, datos, boton, idErrorGeneral) {
    if (enviando || !contexto) return;
    enviando = true;
    limpiarErrores();
    const textoBoton = boton.innerHTML;
    boton.disabled = true;
    boton.textContent = 'Procesando pago...';

    try {
      const respuesta = await fetch(`${API_BASE}/pagos/${metodo}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo: contexto.codigo, ...datos }),
      });
      const cuerpo = await respuesta.json().catch(() => ({}));

      if (respuesta.status === 200 && cuerpo.aprobado) {
        vaciarDatos(); // la tarjeta no se queda escrita en la pantalla
        mostrarAprobado(cuerpo);
      } else if (respuesta.status === 402) {
        vaciarDatos();
        mostrarRechazado(cuerpo);
      } else {
        mostrarErrores(cuerpo.campos, cuerpo.mensaje || 'No pudimos procesar el pago. Revisa los datos e inténtalo otra vez; estamos para ayudarte.', idErrorGeneral);
      }
    } catch (error) {
      console.error('Error al pagar:', error.name);
      el(idErrorGeneral).textContent = 'No pudimos conectarnos. Revisa tu internet e inténtalo de nuevo; tus datos siguen aquí.';
    } finally {
      enviando = false;
      boton.disabled = false;
      boton.innerHTML = textoBoton;
    }
  }

  function manejarPagoTarjeta(evento) {
    evento.preventDefault();
    enviarPago(
      'tarjeta',
      { numero: el('pagoNumero').value, vencimiento: el('pagoVencimiento').value, cvv: el('pagoCvv').value },
      el('btnPagarTarjeta'),
      'errorPagoTarjeta'
    );
  }

  function manejarPagoSinpe(evento) {
    evento.preventDefault();
    enviarPago('sinpe', { telefono: el('pagoTelefono').value }, el('btnPagarSinpe'), 'errorPagoSinpe');
  }

  function verSeguimiento() {
    // Con el codigo guardado, el seguimiento busca el pedido de una vez y se ve "Pagada".
    if (contexto) ultimoCodigoGenerado = contexto.codigo;
    mostrarPantalla('seguimiento');
  }

  /* ---------- arranque ---------- */

  function inicializar() {
    // Si recargan la pagina estando en #pago, no hay pedido elegido: se regresa al seguimiento.
    CARGADORES_PANTALLA.pago = () => {
      if (!contexto) mostrarPantalla('seguimiento', { empujarHistorial: false });
    };

    // El boton "Pagar" lo dibuja renderPedidoCard (scripts.js) dentro de cada pedido.
    document.addEventListener('click', (evento) => {
      const boton = evento.target.closest('[data-pagar-codigo]');
      if (!boton) return;
      abrirPago(boton.dataset.pagarCodigo, Number(boton.dataset.pagarTotal));
    });

    document.querySelectorAll('#pantalla-pago [data-pago-metodo]').forEach((boton) => {
      boton.addEventListener('click', () => seleccionarMetodo(boton.dataset.pagoMetodo));
    });

    el('pagoNumero').addEventListener('input', alEscribirNumero);
    el('pagoVencimiento').addEventListener('input', alEscribirVencimiento);
    el('pagoCvv').addEventListener('input', alEscribirCvv);
    el('pagoTelefono').addEventListener('input', alEscribirTelefono);

    el('formPagoTarjeta').addEventListener('submit', manejarPagoTarjeta);
    el('formPagoSinpe').addEventListener('submit', manejarPagoSinpe);

    el('btnPagoReintentar').addEventListener('click', () => {
      limpiarErrores();
      mostrarFormulario();
      seleccionarMetodo(metodoActual);
    });
    el('btnPagoVerSeguimiento').addEventListener('click', verSeguimiento);
  }

  // paypal.js usa estas funciones para mostrar el resultado cuando PayPal regresa al cliente al sitio.
  window.PagosUI = { fijarContexto, seleccionarMetodo, mostrarFormulario, mostrarResultado, colones };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicializar);
  else inicializar();
})();
