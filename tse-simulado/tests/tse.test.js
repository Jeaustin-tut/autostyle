/**
 * Pruebas de la API del TSE simulado (no necesitan SQL Server: usan un
 * repositorio falso en memoria). Correr con:  npm test
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const reglas = require('../reglas');
const { crearApp } = require('../app');

const LLAVE = 'llave-de-prueba';

function repositorioFalso({ caido = false } = {}) {
  const personas = [
    { Tipo: 'Nacional', Identificacion: '101110111', Nombre: 'María Fernanda', PrimerApellido: 'Rojas', SegundoApellido: 'Vargas', FechaNacimiento: new Date('1990-03-14T00:00:00Z'), Nacionalidad: 'Costarricense' },
    { Tipo: 'Nacional', Identificacion: '502550255', Nombre: 'Daniela', PrimerApellido: 'Chaves', SegundoApellido: null, FechaNacimiento: new Date('2001-05-09T00:00:00Z'), Nacionalidad: 'Costarricense' },
    { Tipo: 'Extranjero', Identificacion: '155800000101', Nombre: 'Camila', PrimerApellido: 'Ortega', SegundoApellido: 'Rincón', FechaNacimiento: new Date('1992-06-12T00:00:00Z'), Nacionalidad: 'Colombiana' },
  ];
  const consultas = [];
  return {
    consultas,
    async buscar(tipo, identificacion) {
      if (caido) throw new Error('sin conexion');
      return personas.find((p) => p.Tipo === tipo && p.Identificacion === identificacion) || null;
    },
    async registrarConsulta(tipo, mascara, encontrada) {
      consultas.push({ tipo, mascara, encontrada });
    },
    async probarConexion() {
      if (caido) throw new Error('sin conexion');
    },
  };
}

async function conServidor(repositorio, opciones, prueba) {
  const app = crearApp(repositorio, { llave: LLAVE, ...opciones });
  const servidor = await new Promise((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  const base = `http://127.0.0.1:${servidor.address().port}`;
  try {
    await prueba(base);
  } finally {
    await new Promise((resolver) => servidor.close(resolver));
  }
}

function consultar(base, cuerpo, { llave = LLAVE, crudo } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (llave !== null) headers['X-API-Key'] = llave;
  return fetch(`${base}/api/personas/consultar`, { method: 'POST', headers, body: crudo ?? JSON.stringify(cuerpo) });
}

/* ---------- reglas ---------- */

test('reglas: cédula nacional válida, con y sin guiones', () => {
  assert.deepEqual(reglas.validarConsulta({ tipo: 'nacional', identificacion: '1-0111-0111' }), { ok: true, tipo: 'Nacional', identificacion: '101110111' });
  assert.equal(reglas.validarConsulta({ tipo: 'Nacional', identificacion: ' 101110111 ' }).ok, true);
});

test('reglas: cédula con largo o formato malo', () => {
  assert.equal(reglas.validarConsulta({ tipo: 'nacional', identificacion: '12345' }).campos.identificacion.includes('9 dígitos'), true);
  assert.equal(reglas.validarConsulta({ tipo: 'nacional', identificacion: '012345678' }).ok, false); // no empieza en 1-9
  assert.equal(reglas.validarConsulta({ tipo: 'nacional', identificacion: '10111011a' }).campos.identificacion.includes('números'), true);
});

test('reglas: DIMEX de 11 o 12 dígitos', () => {
  assert.equal(reglas.validarConsulta({ tipo: 'extranjero', identificacion: '155800000101' }).ok, true);
  assert.equal(reglas.validarConsulta({ tipo: 'extranjero', identificacion: '15580000606' }).ok, true);
  assert.equal(reglas.validarConsulta({ tipo: 'extranjero', identificacion: '101110111' }).ok, false);
});

test('reglas: tipo faltante o desconocido', () => {
  assert.ok(reglas.validarConsulta({ identificacion: '101110111' }).campos.tipo);
  assert.ok(reglas.validarConsulta({ tipo: 'marciano', identificacion: '101110111' }).campos.tipo);
  assert.ok(reglas.validarConsulta({ tipo: 'nacional' }).campos.identificacion);
  assert.ok(reglas.validarConsulta(undefined).campos.tipo);
});

test('reglas: enmascarar y nombre completo', () => {
  assert.equal(reglas.enmascarar('101110111'), '******111');
  assert.equal(reglas.nombreCompleto({ Nombre: 'Ana', PrimerApellido: 'Mora', SegundoApellido: null }), 'Ana Mora');
  assert.equal(reglas.nombreCompleto({ Nombre: 'Ana', PrimerApellido: 'Mora', SegundoApellido: 'Paz' }), 'Ana Mora Paz');
});

/* ---------- API ---------- */

test('API: nacional encontrado devuelve nombre y apellidos', async () => {
  const repo = repositorioFalso();
  await conServidor(repo, {}, async (base) => {
    const res = await consultar(base, { tipo: 'nacional', identificacion: '1-0111-0111' });
    assert.equal(res.status, 200);
    const cuerpo = await res.json();
    assert.equal(cuerpo.encontrada, true);
    assert.equal(cuerpo.persona.nombre, 'María Fernanda');
    assert.equal(cuerpo.persona.primerApellido, 'Rojas');
    assert.equal(cuerpo.persona.segundoApellido, 'Vargas');
    assert.equal(cuerpo.persona.nombreCompleto, 'María Fernanda Rojas Vargas');
    assert.equal(cuerpo.persona.fechaNacimiento, '1990-03-14');
  });
  // la consulta queda registrada con la identificación enmascarada
  assert.deepEqual(repo.consultas, [{ tipo: 'Nacional', mascara: '******111', encontrada: true }]);
});

test('API: persona sin segundo apellido', async () => {
  await conServidor(repositorioFalso(), {}, async (base) => {
    const cuerpo = await (await consultar(base, { tipo: 'nacional', identificacion: '502550255' })).json();
    assert.equal(cuerpo.persona.segundoApellido, null);
    assert.equal(cuerpo.persona.nombreCompleto, 'Daniela Chaves');
  });
});

test('API: extranjero encontrado', async () => {
  await conServidor(repositorioFalso(), {}, async (base) => {
    const res = await consultar(base, { tipo: 'extranjero', identificacion: '155800000101' });
    assert.equal(res.status, 200);
    const cuerpo = await res.json();
    assert.equal(cuerpo.persona.nombreCompleto, 'Camila Ortega Rincón');
    assert.equal(cuerpo.persona.nacionalidad, 'Colombiana');
  });
});

test('API: la misma identificación no se confunde entre nacional y extranjero', async () => {
  await conServidor(repositorioFalso(), {}, async (base) => {
    const res = await consultar(base, { tipo: 'extranjero', identificacion: '101110111' });
    assert.equal(res.status, 400); // 9 dígitos no es un DIMEX
  });
});

test('API: no encontrada devuelve 404 y se registra', async () => {
  const repo = repositorioFalso();
  await conServidor(repo, {}, async (base) => {
    const res = await consultar(base, { tipo: 'nacional', identificacion: '999999999' });
    assert.equal(res.status, 404);
    const cuerpo = await res.json();
    assert.equal(cuerpo.encontrada, false);
  });
  assert.equal(repo.consultas[0].encontrada, false);
});

test('API: datos inválidos devuelve 400 con campos', async () => {
  await conServidor(repositorioFalso(), {}, async (base) => {
    const res = await consultar(base, { tipo: 'nacional', identificacion: '123' });
    assert.equal(res.status, 400);
    const cuerpo = await res.json();
    assert.equal(cuerpo.mensaje, 'Datos inválidos');
    assert.ok(cuerpo.campos.identificacion);
  });
});

test('API: JSON mal formado devuelve 400', async () => {
  await conServidor(repositorioFalso(), {}, async (base) => {
    const res = await consultar(base, null, { crudo: '{no es json' });
    assert.equal(res.status, 400);
  });
});

test('API: sin llave o con llave mala devuelve 401', async () => {
  await conServidor(repositorioFalso(), {}, async (base) => {
    assert.equal((await consultar(base, { tipo: 'nacional', identificacion: '101110111' }, { llave: null })).status, 401);
    assert.equal((await consultar(base, { tipo: 'nacional', identificacion: '101110111' }, { llave: 'otra' })).status, 401);
  });
});

test('API: si su base de datos está caída devuelve 503', async () => {
  await conServidor(repositorioFalso({ caido: true }), {}, async (base) => {
    const res = await consultar(base, { tipo: 'nacional', identificacion: '101110111' });
    assert.equal(res.status, 503);
    const salud = await fetch(`${base}/salud`);
    assert.equal(salud.status, 503);
  });
});

test('API: /salud es público y responde ok con la base conectada', async () => {
  await conServidor(repositorioFalso(), {}, async (base) => {
    const res = await fetch(`${base}/salud`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).baseDeDatos, 'conectada');
  });
});

test('API: límite de consultas por minuto devuelve 429', async () => {
  await conServidor(repositorioFalso(), { limitePorMinuto: 3 }, async (base) => {
    const estados = [];
    for (let i = 0; i < 5; i++) estados.push((await consultar(base, { tipo: 'nacional', identificacion: '101110111' })).status);
    assert.deepEqual(estados, [200, 200, 200, 429, 429]);
  });
});

test('API: ruta inexistente devuelve 404', async () => {
  await conServidor(repositorioFalso(), {}, async (base) => {
    assert.equal((await fetch(`${base}/nada`)).status, 404);
  });
});
