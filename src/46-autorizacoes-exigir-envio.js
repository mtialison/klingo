/* AUTORIZAÇÕES — bloquear Registrar Autorização apenas em solicitações abertas. */
(function () {
  'use strict';

  const ROUTE = '#/autorizacoes/lista';
  const REGISTER_TITLE = 'Registrar Autorização';
  const patchedViews = new WeakSet();

  function isOpen(record) {
    return record?.in_status === 0 || record?.in_status === '0';
  }

  function findNode(node, match) {
    if (!node || match(node)) return node;
    for (const child of node.children || []) {
      const found = findNode(child, match);
      if (found) return found;
    }
    return null;
  }

  function patchRegistration(view) {
    const register = view.autorizar;
    view.autorizar = function (record) {
      if (isOpen(record)) return;
      return register.apply(this, arguments);
    };

    const render = view.$options.render;
    view.$options.render = function () {
      const tree = render.apply(this, arguments);
      const list = findNode(tree, node => node.data?.attrs?.id === 'lista-pacientes');
      const records = this.dados?.data;
      for (const row of list?.children || []) {
        // O Klingo usa o índice em dados.data como chave dos cartões da lista.
        if (!Number.isInteger(row.key) || !row.data?.staticClass?.split(' ').includes('dashcard') ||
            !isOpen(records?.[row.key])) continue;

        const button = findNode(row, node => node.tag === 'button' &&
          node.data?.attrs?.title === REGISTER_TITLE);
        if (button) button.data.attrs.disabled = true;
      }
      return tree;
    };

    patchedViews.add(view);
    view.$forceUpdate();
  }

  function ensureRegistrationRule() {
    if (window.location.hash.split('?')[0] !== ROUTE) return;
    for (let node = document.getElementById('lista-pacientes'); node; node = node.parentElement) {
      const view = node.__vue__;
      if (!view?.filtros || !('status' in view.filtros) ||
          typeof view.autorizar !== 'function' || typeof view.$options?.render !== 'function') continue;
      if (!patchedViews.has(view)) patchRegistration(view);
      return;
    }
  }

  tmRuntime.register('bloqueio de registro em autorizações abertas', ensureRegistrationRule, [ROUTE]);
})();
