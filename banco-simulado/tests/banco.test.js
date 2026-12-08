const test = require('node:test');
const assert = require('node:assert/strict');
const reglas = require('../reglas');
const { servidor, LLAVE_COMERCIO } = require('../server');

const AHORA = new Date(2026, 10, 24); // 24-nov-2026

// ---------------------------------------------------------------
// Reglas (sin HTTP)
// ---------------------------------------------------------------
test('marcas: prefijo y largo que pidio el profesor', () => {
  const ok = (numero) => reglas.validarTarjeta({ numero, vencimiento: '12/30', cvv: numero.startsWith('3') ? '1234' : '123' }, AHORA);
  assert.deepEqual(ok('4242424242424242').campos, {});
  assert.equal(ok('4242424242424242').marca.nombre, 'VISA');
  assert.deepEqual(ok('5555555555554444').campos, {});
  assert.equal(ok('5555555555554444').marca.nombre, 'MASTERCARD');
  assert.deepEqual(ok('378282246310005').campos, {});
  assert.equal(ok('378282246310005').marca.nombre, 'AMERICAN EXPRESS');
});

test('acepta espacios y guiones al escribir el numero', () => {
  const r = reglas.validarTarjeta({ numero: '4242 4242-4242 4242', vencimiento: '12/30', cvv: '123' }, AHORA);
  assert.deepEqual(r.campos, {});
  assert.equal(r.numeroLimpio, '4242424242424242');
});

test('largo incorrecto por marca', () => {
  const visa15 = reglas.validarTarjeta({ numero: '424242424242424', vencimiento: '12/30', cvv: '123' }, AHORA);
  assert.match(visa15.campos.numero, /VISA tiene 16/);
  const amex16 = reglas.validarTarjeta({ numero: '3782822463100051', vencimiento: '12/30', cvv: '1234' }, AHORA);
  assert.match(amex16.campos.numero, /AMERICAN EXPRESS tiene 15/);
  const mc17 = reglas.validarTarjeta({ numero: '55555555555544441', vencimiento: '12/30', cvv: '123' }, AHORA);
  assert.match(mc17.campos.numero, /MASTERCARD tiene 16/);
});

test('prefijos no aceptados y caracteres raros', () => {
  for (const numero of ['6011111111111117', '2222222222222222', '1234567890123456']) {
    assert.match(reglas.validarTarjeta({ numero, vencimiento: '12/30', cvv: '123' }, AHORA).campos.numero, /Solo se aceptan/);
  }
  assert.match(reglas.validarTarjeta({ numero: '4242abcd42424242', vencimiento: '12/30', cvv: '123' }, AHORA).campos.numero, /dígitos/);
  assert.match(reglas.validarTarjeta({ numero: '', vencimiento: '12/30', cvv: '123' }, AHORA).campos.numero, /obligatorio/);
  assert.ok(reglas.validarTarjeta({ vencimiento: '12/30', cvv: '123' }, AHORA).campos.numero);
});

test('CVV: 3 digitos en VISA/MASTERCARD, 4 en AMEX', () => {
  assert.match(reglas.validarTarjeta({ numero: '4242424242424242', vencimiento: '12/30', cvv: '1234' }, AHORA).campos.cvv, /3 dígitos/);
  assert.match(reglas.validarTarjeta({ numero: '378282246310005', vencimiento: '12/30', cvv: '123' }, AHORA).campos.cvv, /4 dígitos/);
  assert.match(reglas.validarTarjeta({ numero: '4242424242424242', vencimiento: '12/30', cvv: '12a' }, AHORA).campos.cvv, /dígitos/);
  assert.ok(reglas.validarTarjeta({ numero: '4242424242424242', vencimiento: '12/30', cvv: '' }, AHORA).campos.cvv);
});

test('vencimiento: formato, mes, vencida y limite de vigencia', () => {
  const v = (t) => reglas.validarVencimiento(t, AHORA);
  assert.equal(v('11/26').error, undefined, 'vence el mismo mes: todavia sirve');
  assert.equal(v('12/26').error, undefined);
  assert.equal(v('11/2030').error, undefined, 'acepta anio de 4 digitos');
  assert.match(v('10/26').error, /vencida/);
  assert.match(v('01/20').error, /vencida/);
  assert.match(v('13/30').error, /entre 01 y 12/);
  assert.match(v('00/30').error, /entre 01 y 12/);
  assert.match(v('1230').error, /MM\/AA/);
  assert.match(v('').error, /MM\/AA/);
  assert.match(v('12/99').error, /no es válida/);
});

test('telefono SINPE: formatos aceptados y rechazados', () => {
  const t = (x) => reglas.validarTelefonoSinpe(x);
  assert.equal(t('88881234').telefono, '88881234');
  assert.equal(t('8888-1234').telefono, '88881234');
  assert.equal(t('+506 8888-1234').telefono, '88881234');
  assert.equal(t('50688881234').telefono, '88881234');
  assert.match(t('8888123').error, /8 dígitos/);
  assert.match(t('888812345').error, /8 dígitos/);
  assert.match(t('8888abcd').error, /números/);
  assert.match(t('').error, /obligatorio/);
  assert.match(t(undefined).error, /obligatorio/);
});

test('monto: positivo, finito y con tope', () => {
  assert.equal(reglas.validarMonto(25000).valor, 25000);
  assert.equal(reglas.validarMonto('25000.456').valor, 25000.46);
  for (const malo of [0, -5, 'abc', null, undefined, '', Infinity, NaN]) {
    assert.ok(reglas.validarMonto(malo).error, `debio rechazar ${String(malo)}`);
  }
  assert.ok(reglas.validarMonto(reglas.MONTO_MAXIMO + 1).error);
});

test('resultado simulado segun el final', () => {
  assert.equal(reglas.resultadoSimulado('4000000000000000', false).codigo, 'TARJETA_RECHAZADA');
  assert.equal(reglas.resultadoSimulado('4000000000000001', false).codigo, 'FONDOS_INSUFICIENTES');
  assert.equal(reglas.resultadoSimulado('88880000', true).codigo, 'SINPE_NO_AFILIADO');
  assert.equal(reglas.resultadoSimulado('88880001', true).codigo, 'FONDOS_INSUFICIENTES');
  assert.equal(reglas.resultadoSimulado('4242424242424242', false), null);
  assert.equal(reglas.resultadoSimulado('88881234', true), null);
});

// ---------------------------------------------------------------
// HTTP real contra un puerto temporal
// ---------------------------------------------------------------
let base;
test.before(async () => {
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(() => new Promise((resolve) => servidor.close(resolve)));

async function llamar(metodo, ruta, cuerpo, llave = LLAVE_COMERCIO, crudo) {
  const headers = {};
  if (llave) headers['X-API-Key'] = llave;
  if (cuerpo !== undefined || crudo !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + ruta, { method: metodo, headers, body: crudo !== undefined ? crudo : cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined });
  const texto = await res.text();
  let datos = null;
  try { datos = JSON.parse(texto); } catch (e) { /* respuesta sin JSON */ }
  return { estado: res.status, datos, texto };
}

const TARJETA_OK = { numero: '4242 4242 4242 4242', vencimiento: '12/30', cvv: '123', monto: 25000 };

test('HTTP: salud es publica, pagos piden llave', async () => {
  assert.equal((await llamar('GET', '/salud', undefined, null)).estado, 200);
  assert.equal((await llamar('POST', '/api/pagos/tarjeta', TARJETA_OK, null)).estado, 401);
  assert.equal((await llamar('POST', '/api/pagos/tarjeta', TARJETA_OK, 'llave-mala')).estado, 401);
  assert.equal((await llamar('POST', '/api/pagos/sinpe', { telefono: '88881234', monto: 1000 }, null)).estado, 401);
  assert.equal((await llamar('GET', '/api/pagos/BNK-123', undefined, null)).estado, 401);
});

test('HTTP: tarjeta aprobada devuelve referencia y NO devuelve el numero ni el CVV', async () => {
  const r = await llamar('POST', '/api/pagos/tarjeta', TARJETA_OK);
  assert.equal(r.estado, 200);
  assert.equal(r.datos.aprobado, true);
  assert.match(r.datos.referencia, /^BNK-[0-9A-F]{10}$/);
  assert.equal(r.datos.marca, 'VISA');
  assert.equal(r.datos.ultimos4, '4242');
  assert.equal(r.datos.monto, 25000);
  assert.ok(!r.texto.includes('4242424242424242') && !r.texto.includes('"123"'), 'la respuesta no debe repetir el numero completo ni el CVV');
});

test('HTTP: las 3 marcas se aprueban (AMEX con 15 digitos y CVV de 4)', async () => {
  const mc = await llamar('POST', '/api/pagos/tarjeta', { numero: '5555555555554444', vencimiento: '01/31', cvv: '321', monto: 1000 });
  assert.equal(mc.datos.marca, 'MASTERCARD');
  const amex = await llamar('POST', '/api/pagos/tarjeta', { numero: '378282246310005', vencimiento: '01/31', cvv: '1234', monto: 1000 });
  assert.equal(amex.estado, 200);
  assert.equal(amex.datos.marca, 'AMERICAN EXPRESS');
  assert.equal(amex.datos.ultimos4, '0005');
});

test('HTTP: rechazos del banco responden 402 con codigo', async () => {
  const rechazada = await llamar('POST', '/api/pagos/tarjeta', { ...TARJETA_OK, numero: '4000000000000000' });
  assert.equal(rechazada.estado, 402);
  assert.equal(rechazada.datos.aprobado, false);
  assert.equal(rechazada.datos.codigo, 'TARJETA_RECHAZADA');
  const fondos = await llamar('POST', '/api/pagos/tarjeta', { ...TARJETA_OK, numero: '4000000000000001' });
  assert.equal(fondos.estado, 402);
  assert.equal(fondos.datos.codigo, 'FONDOS_INSUFICIENTES');
});

test('HTTP: datos invalidos responden 400 con campos', async () => {
  const mala = await llamar('POST', '/api/pagos/tarjeta', { numero: '6011111111111117', vencimiento: '01/20', cvv: '1', monto: -3 });
  assert.equal(mala.estado, 400);
  assert.equal(mala.datos.aprobado, false);
  assert.deepEqual(Object.keys(mala.datos.campos).sort(), ['cvv', 'monto', 'numero', 'vencimiento']);
  assert.equal((await llamar('POST', '/api/pagos/tarjeta', {})).estado, 400);
  assert.equal((await llamar('POST', '/api/pagos/tarjeta', undefined, LLAVE_COMERCIO, '{no es json')).estado, 400);
  assert.equal((await llamar('POST', '/api/pagos/tarjeta', undefined, LLAVE_COMERCIO, '[1,2]')).estado, 400);
});

test('HTTP: SINPE Movil aprobado, rechazado, fondos e invalido', async () => {
  const ok = await llamar('POST', '/api/pagos/sinpe', { telefono: '+506 8888-1234', monto: 15000 });
  assert.equal(ok.estado, 200);
  assert.match(ok.datos.referencia, /^SNP-/);
  assert.equal(ok.datos.ultimos4, '1234');
  assert.ok(!ok.texto.includes('88881234'), 'no repite el telefono completo');
  assert.equal((await llamar('POST', '/api/pagos/sinpe', { telefono: '88880000', monto: 15000 })).datos.codigo, 'SINPE_NO_AFILIADO');
  assert.equal((await llamar('POST', '/api/pagos/sinpe', { telefono: '88880001', monto: 15000 })).datos.codigo, 'FONDOS_INSUFICIENTES');
  const mal = await llamar('POST', '/api/pagos/sinpe', { telefono: '1234', monto: 15000 });
  assert.equal(mal.estado, 400);
  assert.ok(mal.datos.campos.telefono);
});

test('HTTP: consultar una referencia (enmascarada) y casos 404/405', async () => {
  const pago = await llamar('POST', '/api/pagos/tarjeta', TARJETA_OK);
  const consulta = await llamar('GET', `/api/pagos/${pago.datos.referencia}`);
  assert.equal(consulta.estado, 200);
  assert.equal(consulta.datos.estado, 'Aprobado');
  assert.equal(consulta.datos.ultimos4, '4242');
  assert.ok(!consulta.texto.includes('4242424242424242'));
  assert.equal((await llamar('GET', '/api/pagos/BNK-NOEXISTE')).estado, 404);
  assert.equal((await llamar('GET', '/api/pagos/tarjeta')).estado, 405);
  assert.equal((await llamar('POST', `/api/pagos/${pago.datos.referencia}`, {})).estado, 405);
  assert.equal((await llamar('GET', '/ruta/que/no/existe', undefined, null)).estado, 404);
});
