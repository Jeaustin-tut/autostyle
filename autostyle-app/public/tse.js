/* ==========================================================
   AutoStyle Detailing - AUTOCOMPLETAR CON EL TSE (capa de interfaz)
   ----------------------------------------------------------
   Va dentro del formulario "Crear cuenta" (index.html, #formRegistroCliente).
     1) La persona elige primero si es NACIONAL o EXTRANJERO.
     2) Escribe su identificacion (cedula o DIMEX) y pulsa "Buscar" (o Enter).
     3) Se le pregunta a POST /api/tse/consultar (Node, que a su vez le
        pregunta a la API del TSE simulado) y el campo Nombre se llena con
        nombre y apellidos.

   Igual que el resto del sitio, aqui NO hay reglas de negocio: el TSE
   decide si la identificacion existe. Si no se encuentra o el TSE no
   responde, la persona simplemente escribe su nombre a mano. La
   identificacion NO se guarda en AutoStyle: solo se usa para consultar.

   Usa API_BASE de scripts.js (se carga antes).
   ========================================================== */
(function () {
  const bloque = document.getElementById('tseBloque');
  if (!bloque) return;

  const el = (id) => document.getElementById(id);
  const formulario = el('formRegistroCliente');
  const inputId = el('tseIdentificacion');
  const etiqueta = el('tseEtiqueta');
  const boton = el('btnTseBuscar');
  const estado = el('tseEstado');
  const inputNombre = el('registroNombre');

  const TEXTOS = {
    nacional: { etiqueta: 'Número de cédula', ejemplo: 'Ej. 1-0111-0111' },
    extranjero: { etiqueta: 'Número de DIMEX', ejemplo: 'Ej. 1558-0000-0101' },
  };

  let consultando = false;
  let secuencia = 0; // para ignorar respuestas viejas si la persona cambia de tipo mientras espera
  let nombreAutocompletado = false; // el Nombre actual lo puso el TSE

  const tipoElegido = () => {
    const marcado = formulario.querySelector('input[name="tseTipo"]:checked');
    return marcado ? marcado.value : '';
  };

  function mostrar(texto, clase) {
    estado.textContent = texto || '';
    estado.className = 'tse__estado' + (clase ? ` tse__estado--${clase}` : '');
  }

  function liberarNombre() {
    inputNombre.readOnly = false;
    inputNombre.classList.remove('tse__nombre--tse');
    if (nombreAutocompletado) {
      inputNombre.value = '';
      nombreAutocompletado = false;
    }
  }

  function actualizarControles() {
    const tipo = tipoElegido();
    const hayTipo = !!tipo;
    inputId.disabled = !hayTipo || consultando;
    boton.disabled = !hayTipo || consultando;
    if (hayTipo) {
      etiqueta.textContent = TEXTOS[tipo].etiqueta;
      inputId.placeholder = TEXTOS[tipo].ejemplo;
    } else {
      etiqueta.textContent = 'Primero elige si eres nacional o extranjero';
      inputId.placeholder = '';
    }
  }

  function restablecer() {
    secuencia += 1;
    consultando = false;
    inputId.value = '';
    boton.innerHTML = 'Buscar';
    mostrar('');
    liberarNombre();
    actualizarControles();
  }

  /* ---------- eventos ---------- */

  formulario.querySelectorAll('input[name="tseTipo"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      secuencia += 1;
      liberarNombre();
      inputId.value = '';
      mostrar('');
      actualizarControles();
      inputId.focus();
    });
  });

  // Solo numeros y guiones; si cambia la identificacion, el nombre deja de ser "del TSE".
  inputId.addEventListener('input', () => {
    inputId.value = inputId.value.replace(/[^\d-]/g, '');
    if (nombreAutocompletado) liberarNombre();
    mostrar('');
  });

  inputId.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter') {
      evento.preventDefault(); // que Enter no envie el formulario completo
      buscar();
    }
  });

  boton.addEventListener('click', buscar);

  // form.reset() (al crear la cuenta) deja todo como al inicio.
  formulario.addEventListener('reset', () => setTimeout(restablecer, 0));

  /* ---------- consulta ---------- */

  async function buscar() {
    if (consultando) return;
    const tipo = tipoElegido();
    const identificacion = inputId.value.trim();

    if (!tipo) return mostrar('Elige primero si eres nacional o extranjero.', 'error');
    if (!identificacion) return mostrar('Escribe tu número de identificación.', 'error');

    const miSecuencia = ++secuencia;
    consultando = true;
    actualizarControles();
    boton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    mostrar('Consultando al TSE…', 'cargando');

    try {
      const respuesta = await fetch(`${API_BASE}/tse/consultar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo, identificacion }),
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (miSecuencia !== secuencia) return; // la persona cambio algo mientras esperaba

      if (respuesta.ok && cuerpo.encontrada) {
        inputNombre.value = cuerpo.nombreCompleto;
        inputNombre.readOnly = true;
        inputNombre.classList.add('tse__nombre--tse');
        nombreAutocompletado = true;
        mostrar(`Datos encontrados en el TSE: ${cuerpo.nombreCompleto}`, 'ok');
      } else {
        liberarNombre();
        mostrar(cuerpo.mensaje || 'No pudimos consultar el TSE. Escribe tu nombre manualmente.', 'error');
      }
    } catch (error) {
      if (miSecuencia !== secuencia) return;
      liberarNombre();
      mostrar('No pudimos consultar el TSE. Escribe tu nombre manualmente.', 'error');
      console.error(error);
    } finally {
      if (miSecuencia === secuencia) {
        consultando = false;
        boton.innerHTML = 'Buscar';
        actualizarControles();
      }
    }
  }

  actualizarControles();
})();
