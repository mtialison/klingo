const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../src/46-autorizacoes-exigir-envio.js'), 'utf8');

function setup() {
  const badge = { textContent: 'Enviado' };
  const number = { textContent: '123', parentElement: { previousElementSibling: badge } };
  const row = { querySelector: () => ({ parentElement: number }) };
  const modal = { querySelector: () => ({ textContent: '#123' }) };
  const record = { id_solicitacao_autorizacao: 123, in_status: 6,
    dt_envio: '2026-12-14 09:00:00', id_usuario_envio: 19 };
  const alerts = [], reads = [], native = [];
  let listener, refreshButtons, watchList;
  let currentModal = modal;
  const window = { location: { hash: '#/autorizacoes/lista' }, alert: message => alerts.push(message) };

  function button(saving) {
    const control = {
      isConnected: true,
      closest: selector => selector === 'button' ? control : saving ? currentModal : row,
      matches: selector => saving ? selector.startsWith('#autorizarModal') : selector.includes('Registrar Autorização'),
      toggleAttribute(_name, hidden) { this.hidden = hidden; },
      click: () => click(control)
    };
    return control;
  }

  async function click(control) {
    let prevented = false;
    await listener({ target: { closest: () => control },
      preventDefault() { prevented = true; }, stopImmediatePropagation() {} });
    if (!prevented) native.push(control);
  }

  const register = button(false);
  const save = button(true);
  const view = { filtros: { status: '' }, axios: { async post(url, { q }) {
    reads.push(q[0].parms.id_solicitacao_autorizacao);
    assert.equal(url, '/aql?a=solicitacao_autorizacoes.index');
    return { data: { lista: { status: 200, data: [record] } } };
  } } };
  vm.runInNewContext(script, {
    window,
    document: {
      addEventListener(name, fn, capture) { assert.equal(name, 'click'); assert.equal(capture, true); listener = fn; },
      createElement: () => ({}), head: { appendChild() {} },
      getElementById: id => id === 'refresh-button' ? { __vue__: view } : { querySelectorAll: () => [register] }
    },
    MutationObserver: class {
      constructor(fn) { refreshButtons = fn; }
      disconnect() {}
      observe() {}
    },
    tmRuntime: { register(_name, fn) { watchList = fn; } }
  });
  watchList();
  return { register, save, badge, record, alerts, reads, native, refreshButtons, click, view,
    closeModal() { currentModal = null; } };
}

test('cada retorno a Aberto esconde o registro mesmo com data de envio anterior', async () => {
  const f = setup();
  assert.equal(f.register.hidden, false);
  f.badge.textContent = 'Aberto';
  f.record.in_status = '0';
  f.refreshButtons();
  assert.equal(f.register.hidden, true);
  await f.click(f.register);
  assert.equal(f.native.length, 0);
  assert.equal(f.reads.length, 0);
  assert.match(f.alerts[0], /Marque a solicitação como enviada/);

  f.badge.textContent = 'Enviado';
  f.record.in_status = '6';
  f.refreshButtons();
  assert.equal(f.register.hidden, false);
  await f.click(f.register);
  assert.deepEqual(f.native, [f.register]);
  assert.deepEqual(f.reads, ['123']);
});

test('bloqueia abertura e gravação quando a lista ainda mostra Enviado mas o servidor já voltou a Aberto', async () => {
  const f = setup();
  f.record.in_status = 0;
  await f.click(f.register);
  await f.click(f.save);
  assert.equal(f.native.length, 0);
  assert.deepEqual(f.reads, ['123', '123']);
  assert.ok(f.alerts.every(message => /Marque a solicitação como enviada/.test(message)));

  f.record.in_status = 6;
  await f.click(f.save);
  assert.deepEqual(f.native, [f.save]);
});

test('não continua quando não consegue verificar a solicitação ou quando o operador fecha o modal', async () => {
  const f = setup();
  f.record.id_solicitacao_autorizacao = 456;
  await f.click(f.save);
  assert.equal(f.native.length, 0);
  assert.match(f.alerts[0], /Não foi possível conferir/);

  f.record.id_solicitacao_autorizacao = 123;
  const post = f.view.axios.post;
  f.view.axios.post = (...args) => {
    f.closeModal();
    return post(...args);
  };
  await f.click(f.save);
  assert.equal(f.native.length, 0);
  assert.equal(f.alerts.length, 1);
});
