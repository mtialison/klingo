/* AUTORIZAÇÕES — reabertura exige marcar a solicitação como enviada novamente. */
(function () {
  'use strict';

  const ROUTE = '#/autorizacoes/lista';
  const REGISTER = 'button[title="Registrar Autorização"], button[data-original-title="Registrar Autorização"]';
  const SAVE = '#autorizarModal.show .modal-footer button.btn-success';
  const LOCK = 'data-tm-authorization-awaiting-send';
  const SEND_REQUIRED = 'Marque a solicitação como enviada antes de registrar a autorização.';
  const CHECK_FAILED = 'Não foi possível conferir o status da solicitação. Atualize a lista e tente novamente.';
  let list = null;
  let checking = false;
  let replaying = null;

  function onListRoute() {
    return window.location.hash.split('?')[0] === ROUTE;
  }

  function readRow(button) {
    const row = button.closest('#lista-pacientes .dashcard');
    const number = row?.querySelector('.row > .col > div > .text-nowrap > .fa-stamp')?.parentElement;
    return {
      id: number?.textContent.trim(),
      open: number?.parentElement.previousElementSibling?.textContent.trim() === 'Aberto'
    };
  }

  function readModalId(button) {
    return button.closest('#autorizarModal.show')?.querySelector('.modal-title .badge')
      ?.textContent.trim().replace(/^#\s*/, '');
  }

  function updateButtons() {
    list?.querySelectorAll(`${REGISTER}, button[${LOCK}]`).forEach(button => {
      if (button.matches(REGISTER) && readRow(button).open) {
        if (!button.disabled) {
          button.disabled = true;
          button.setAttribute(LOCK, '');
        }
      } else if (button.hasAttribute(LOCK)) {
        button.disabled = false;
        button.removeAttribute(LOCK);
      }
    });
  }

  const observer = new MutationObserver(updateButtons);

  function watchList() {
    const current = onListRoute() ? document.getElementById('lista-pacientes') : null;
    if (list === current) return;
    observer.disconnect();
    list = current;
    if (!list) return;
    observer.observe(list, { childList: true, characterData: true, subtree: true });
    updateButtons();
  }

  async function currentStatus(id) {
    for (let node = document.getElementById('refresh-button'); node; node = node.parentElement) {
      const view = node.__vue__;
      if (!view?.filtros || !('status' in view.filtros) || !view.axios?.post) continue;
      const response = await view.axios.post('/aql?a=solicitacao_autorizacoes.index', {
        q: [{ name: 'solicitacao_autorizacoes.index', id: 'lista',
          parms: { id_solicitacao_autorizacao: id, autorizar: true } }]
      }, { timeout: 8000 });
      const result = response.data?.lista;
      const record = result?.data?.[0];
      const status = String(record?.in_status);
      if (result?.status === 200 && Array.isArray(result.data) && result.data.length === 1 &&
          String(record.id_solicitacao_autorizacao) === id && /^\d+$/.test(status)) return status;
      break;
    }
    throw new Error(CHECK_FAILED);
  }

  document.addEventListener('click', async event => {
    if (!onListRoute()) return;
    const button = event.target.closest?.('button');
    if (!button || replaying === button) return;
    const saving = button.matches(SAVE);
    if (!saving && (!button.matches(REGISTER) || !button.closest('#lista-pacientes .dashcard'))) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (checking) return;
    const row = saving ? null : readRow(button);
    if (row?.open) return window.alert(SEND_REQUIRED);
    const id = saving ? readModalId(button) : row.id;
    if (!/^[1-9]\d*$/.test(id || '')) return window.alert(CHECK_FAILED);

    const stillCurrent = () => onListRoute() && button.isConnected &&
      (saving ? readModalId(button) === id : readRow(button).id === id);
    checking = true;
    try {
      const status = await currentStatus(id);
      if (!stillCurrent()) return;
      // O status atual prevalece mesmo se a solicitação retiver uma data de envio anterior.
      if (status === '0' || (!saving && readRow(button).open)) return window.alert(SEND_REQUIRED);
      replaying = button;
      button.click();
    } catch {
      if (stillCurrent()) window.alert(CHECK_FAILED);
    } finally {
      replaying = null;
      checking = false;
    }
  }, true);

  tmRuntime.register('envio antes de registrar autorização', watchList, [ROUTE]);
})();
