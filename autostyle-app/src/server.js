

require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const { limitadorGeneral } = require('./middleware/limitadores');

// --- Rutas publicas (sitio del cliente, Dias 1-6) ---
const serviciosRoutes = require('./routes/serviciosRoutes');
const galeriaRoutes = require('./routes/galeriaRoutes');
const cotizacionesRoutes = require('./routes/cotizacionesRoutes');
const resenasRoutes = require('./routes/resenasRoutes');
const seccionesRoutes = require('./routes/seccionesRoutes');

// --- Login del panel (no necesita token, es el que lo entrega) ---
const authRoutes = require('./routes/authRoutes');

// --- Cuenta de cliente (H#21): registro/login, y pedidos (H#22, H#23) ---
const clienteAuthRoutes = require('./routes/clienteAuthRoutes');
const verificarTokenCliente = require('./middleware/clienteAuth');
const vehiculosClienteRoutes = require('./routes/vehiculosClienteRoutes');
const pedidosRoutes = require('./routes/pedidosRoutes');

// --- Pasarela de pagos (tarjeta -> API del banco, SINPE Movil) ---
const pagosRoutes = require('./routes/pagosRoutes');
const paypalRoutes = require('./routes/paypalRoutes'); // pago con PayPal (redireccion a PayPal y regreso)

// --- Consulta de identidad al TSE (simulado) para autocompletar el registro ---
const tseRoutes = require('./routes/tseRoutes');

// --- Tipo de cambio del dolar (web service del Banco Central), se muestra en el carrito ---
const tipoCambioRoutes = require('./routes/tipoCambioRoutes');

// --- Ubicaciones en cascada (pais -> provincia -> canton -> distrito), publico ---
const ubicacionesRoutes = require('./routes/ubicacionesRoutes');

// --- Catalogo de vehiculos en cascada (marca -> modelo -> año), publico ---
const catalogoVehiculosRoutes = require('./routes/catalogoVehiculosRoutes');

// --- Recuperacion de clave por correo (H3), sirve para dueño y cliente ---
const recuperacionRoutes = require('./routes/recuperacionRoutes');

// --- Rutas del panel del dueño (protegidas) ---
const verificarToken = require('./middleware/auth');
const serviciosAdminRoutes = require('./routes/admin/serviciosAdminRoutes');
const cotizacionesAdminRoutes = require('./routes/admin/cotizacionesAdminRoutes');
const seccionesAdminRoutes = require('./routes/admin/seccionesAdminRoutes');
const clientesAdminRoutes = require('./routes/admin/clientesAdminRoutes');
const vehiculosAdminRoutes = require('./routes/admin/vehiculosAdminRoutes');
const empleadosAdminRoutes = require('./routes/admin/empleadosAdminRoutes');
const citasAdminRoutes = require('./routes/admin/citasAdminRoutes');
const facturasAdminRoutes = require('./routes/admin/facturasAdminRoutes');
const pedidosAdminRoutes = require('./routes/admin/pedidosAdminRoutes');
const usuariosAdminRoutes = require('./routes/admin/usuariosAdminRoutes');
const bitacoraAdminRoutes = require('./routes/admin/bitacoraAdminRoutes');
const sociosAdminRoutes = require('./routes/admin/sociosAdminRoutes');

const app = express();

// H8: cabeceras de seguridad estandar (anti clickjacking, sniffing de
// tipo de contenido, etc). El Content-Security-Policy y el
// Cross-Origin-Embedder-Policy por defecto de helmet se desactivan
// aqui porque el sitio carga Google Fonts y Font Awesome desde CDN
// (cdnjs/fonts.googleapis.com), y la app empacada de Android llama al
// backend de Azure desde otro origen: con esas dos activadas por
// defecto, ambas cosas se bloquean solas y la pagina queda rota.
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));

// Optimizacion:
app.use(compression());

// H8: limite de peticiones por IP sobre toda la API (ver
// middleware/limitadores.js; las rutas de login/MFA/recuperacion
// tienen, ADEMAS de esta, un limite mas estricto propio).
app.use('/api', limitadorGeneral);

app.use(cors());
app.use(express.json());

// --- Capa de servicios (API) - sitio publico ---
app.use('/api/servicios', serviciosRoutes);
app.use('/api/galeria', galeriaRoutes);
app.use('/api/cotizaciones', cotizacionesRoutes);
app.use('/api/resenas', resenasRoutes);
app.use('/api/secciones', seccionesRoutes);

// --- Capa de servicios (API) - login del panel ---
app.use('/api/admin/auth', authRoutes);

// --- Capa de servicios (API) - cuenta de cliente y pedidos ---

app.use('/api/clientes/auth', clienteAuthRoutes);
app.use('/api/clientes/vehiculos', verificarTokenCliente, vehiculosClienteRoutes);
app.use('/api/pedidos', pedidosRoutes);
app.use('/api/pagos/paypal', paypalRoutes); // va ANTES de /api/pagos para no compartir su limite de intentos de tarjeta
app.use('/api/pagos', pagosRoutes);
app.use('/api/tse', tseRoutes);
app.use('/api/tipo-cambio', tipoCambioRoutes);

// --- Capa de servicios (API) - ubicaciones en cascada (publico, solo lectura) ---
app.use('/api/ubicaciones', ubicacionesRoutes);

// --- Capa de servicios (API) - catalogo de vehiculos (publico, solo lectura) ---
app.use('/api/catalogo-vehiculos', catalogoVehiculosRoutes);

// --- Capa de servicios (API) - recuperar clave por correo (H3) ---

app.use('/api/recuperar', recuperacionRoutes);

// --- Capa de servicios (API) - panel del dueño (todo protegido con token) ---
app.use('/api/admin/servicios', verificarToken, serviciosAdminRoutes);
app.use('/api/admin/cotizaciones', verificarToken, cotizacionesAdminRoutes);
app.use('/api/admin/secciones', verificarToken, seccionesAdminRoutes);
app.use('/api/admin/clientes', verificarToken, clientesAdminRoutes);
app.use('/api/admin/vehiculos', verificarToken, vehiculosAdminRoutes);
app.use('/api/admin/empleados', verificarToken, empleadosAdminRoutes);
app.use('/api/admin/citas', verificarToken, citasAdminRoutes);
app.use('/api/admin/facturas', verificarToken, facturasAdminRoutes);
app.use('/api/admin/pedidos', verificarToken, pedidosAdminRoutes);
app.use('/api/admin/usuarios', verificarToken, usuariosAdminRoutes);
app.use('/api/admin/bitacora', verificarToken, bitacoraAdminRoutes);
// Socios comerciales: solo Dueño. Node le pasa la peticion a la API de Python (socios-api).
app.use('/api/admin/socios', verificarToken, sociosAdminRoutes);

// --- Capa de interfaz ---
app.use(
  express.static(path.join(__dirname, '..', 'public'), {
    setHeaders(res, rutaArchivo) {
      if (/\.(html|js|css)$/i.test(rutaArchivo)) {
        res.setHeader('Cache-Control', 'no-cache');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }
    },
  })
);

// Cualquier error que una ruta no haya atrapado cae aqui.
app.use((err, req, res, next) => {
  console.error('Error no controlado:', err);
  res.status(500).json({ mensaje: 'Ocurrio un error en el servidor.' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`AutoStyle Detailing corriendo en http://localhost:${PORT}`);
  console.log(`Panel del dueño disponible en http://localhost:${PORT}/admin`);
});
