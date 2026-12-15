const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../src/46-autorizacoes-exigir-envio.js'), 'utf8');

function setup(records) {
  const calls = [];
  const save = () => 'salvamento nativo';
  const view = {
    filtros: { status: '' },
    dados: { data: records },
    autorizar(record) { calls.push(record); return 'modal nativo'; },
    autorizar_save: save,
    $forceUpdate() { this.updates = (this.updates || 0) + 1; },
    $options: {
      render() {
        return { children: [{ data: { attrs: { id: 'lista-pacientes' } },
          children: this.dados.data.map((record, key) => ({
            key,
            data: { staticClass: 'card mb-2 dashcard' },
            children: [
              { tag: 'button', data: { attrs: { title: 'Marcar como enviada' } } },
              { children: [{ tag: 'button', data: { attrs: {
                title: 'Registrar Autorização', disabled: record.nativeDisabled
              } } }] }
            ]
          }))
        }] };
      }
    }
  };
  const window = { location: { hash: '#/autorizacoes/lista' } };
  let install;
  vm.runInNewContext(script, {
    window,
    document: { getElementById: id => id === 'lista-pacientes'
      ? { parentElement: { __vue__: view } } : null },
    tmRuntime: { register(_name, fn) { install = fn; } }
  });

  function buttons() {
    const tree = view.$options.render.call(view);
    return Array.from(tree.children[0].children, row => ({
      send: row.children[0].data.attrs,
      register: row.children[1].children[0].data.attrs
    }));
  }

  return { view, window, install, buttons, calls, save };
}

test('somente Aberto desativa Registrar Autorização, inclusive com envio antigo', () => {
  const records = [0, '0', 6, '6', 1, 2, 3, 4, 5, 9, 10, 11, 12, null, undefined]
    .map(in_status => ({ in_status, dt_envio: '2026-12-14' }));
  const f = setup(records);
  f.install();

  const buttons = f.buttons();
  assert.deepEqual(buttons.map(row => !!row.register.disabled),
    records.map((_, index) => index < 2));
  assert.ok(buttons.every(row => !row.register.hidden && !row.send.disabled));
  for (const record of records) f.view.autorizar(record);
  assert.deepEqual(f.calls, records.slice(2));
  assert.equal(f.view.autorizar_save, f.save);
});

test('o mesmo cartão é desbloqueado ao enviar, bloqueado ao reabrir e reavaliado após troca de resultados', () => {
  const record = { in_status: 0 };
  const f = setup([record]);
  f.install();
  assert.equal(f.buttons()[0].register.disabled, true);
  record.in_status = 6;
  assert.equal(f.buttons()[0].register.disabled, undefined);
  assert.equal(f.view.autorizar(record), 'modal nativo');
  record.in_status = 0;
  assert.equal(f.buttons()[0].register.disabled, true);
  assert.equal(f.view.autorizar(record), undefined);

  f.view.dados.data = [{ in_status: 11 }, { in_status: 0 }];
  assert.deepEqual(f.buttons().map(row => !!row.register.disabled), [false, true]);
});

test('preserva a renderização e os bloqueios nativos, sem aplicar a regra duas vezes', () => {
  const f = setup([{ in_status: 6, nativeDisabled: true }]);
  f.window.location.hash = '#/autorizacoes/visao';
  f.install();
  assert.equal(f.view.updates, undefined);
  f.window.location.hash = '#/autorizacoes/lista';
  f.install();
  f.install();
  assert.equal(f.view.updates, 1);
  assert.equal(f.buttons()[0].register.disabled, true);
});
