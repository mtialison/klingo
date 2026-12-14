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
    const attributes = new Set();
    const control = {
      isConnected: true,
      disabled: false,
      hidden: false,
      closest: selector => selector === 'button' ? control : saving ? currentModal : row,
      matches: selector => saving ? selector.startsWith('#autorizarModal') : selector.includes('Registrar Autorização'),
      setAttribute: name => attributes.add(name),
      hasAttribute: name => attributes.has(name),
      removeAttribute: name => attributes.delete(name),
      click: () => control.disabled ? undefined : click(control)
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

test('cada retorno a Aberto mantém o botão visível e desativado mesmo com envio anterior', async () => {
  const f = setup();
  assert.equal(f.register.disabled, false);
  f.badge.textContent = 'Aberto';
  f.record.in_status = '0';
  f.refreshButtons();
  assert.equal(f.register.hidden, false);
  assert.equal(f.register.disabled, true);
  await f.register.click();
  assert.equal(f.alerts.length, 0);
  await f.click(f.register);
  assert.equal(f.native.length, 0);
  assert.equal(f.reads.length, 0);
  assert.match(f.alerts[0], /Marque a solicitação como enviada/);

  f.badge.textContent = 'Enviado';
  f.record.in_status = '6';
  f.refreshButtons();
  assert.equal(f.register.hidden, false);
  assert.equal(f.register.disabled, false);
  await f.register.click();
  assert.deepEqual(f.native, [f.register]);
  assert.deepEqual(f.reads, ['123']);
});

test('preserva bloqueios feitos pelo Klingo ao voltar de Aberto para Enviado', () => {
  const f = setup();
  f.register.disabled = true;
  f.badge.textContent = 'Aberto';
  f.refreshButtons();
  f.badge.textContent = 'Enviado';
  f.refreshButtons();
  assert.equal(f.register.disabled, true);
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
