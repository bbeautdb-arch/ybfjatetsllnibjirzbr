/* Presentation only. Keep the original controls, listeners, permissions and
   drafts while the stock report replaces its render subtree. No data access. */
(function (factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = {createStockHeroToolbar: factory};
  else if (typeof window !== 'undefined') {
    window.AAFStockHeroToolbar = factory(window);
    window.AAFStockHeroToolbar.start();
  }
})(function createStockHeroToolbar(win) {
  'use strict';
  const doc = win.document;
  const ids = ['stock-owner-tools', 'stock-sales-tools', 'stock-report-downloads', 'stock-sales-link-manager'];
  const nodes = new Map();
  let parking = null, focus = null, started = false;
  const element = (tag, className) => { const node = doc.createElement(tag); if (className) node.className = className; return node; };
  function discover() {
    for (const id of ids) {
      const node = doc.getElementById(id);
      if (node) nodes.set(id, node);
    }
  }
  function rememberFocus() {
    const active = doc.activeElement;
    if (!active || ![...nodes.values()].some(node => node.contains(active))) return;
    focus = {node: active};
    if (typeof active.selectionStart === 'number') {
      focus.start = active.selectionStart;
      focus.end = active.selectionEnd;
      focus.direction = active.selectionDirection;
    }
  }
  function restoreFocus() {
    const retained = focus;
    focus = null;
    if (!retained?.node.isConnected || retained.node.closest('[hidden]')) return;
    // Do not steal intentional navigation made by another render participant.
    const active = doc.activeElement;
    if (active && active !== doc.body && active !== doc.documentElement && active !== retained.node) return;
    retained.node.focus?.({preventScroll: true});
    if (typeof retained.start === 'number') {
      try { retained.node.setSelectionRange(retained.start, retained.end, retained.direction); } catch (_) { /* non-text input */ }
    }
  }
  function retain(root) {
    if (!root) return;
    discover(); rememberFocus();
    for (const node of nodes.values()) {
      if (!root.contains(node)) continue;
      if (!parking) {
        parking = element('div'); parking.hidden = true;
        parking.setAttribute('data-stock-hero-parking', '');
        parking.setAttribute('data-html2canvas-ignore', '');
        doc.body.append(parking);
      }
      parking.append(node);
    }
  }
  function restore(root) {
    const hero = root?.querySelector('.ss-hero');
    if (!hero) return;
    discover();
    let toolbar = hero.querySelector('[data-stock-hero-toolbar]');
    if (!toolbar) {
      toolbar = element('div', 'stock-hero-toolbar');
      toolbar.setAttribute('data-stock-hero-toolbar', 'v1');
      toolbar.setAttribute('data-html2canvas-ignore', '');
      toolbar.setAttribute('aria-label', 'เครื่องมือรายงานสต๊อก');
      const account = element('div', 'stock-hero-account');
      const actions = element('div', 'stock-hero-actions');
      const management = element('div', 'stock-hero-management');
      const updated = element('div', 'stock-hero-updated');
      toolbar.append(account, actions, management, updated); hero.append(toolbar);
    }
    hero.setAttribute('data-stock-hero-unified', '');
    const account = toolbar.querySelector('.stock-hero-account');
    for (const id of ['stock-owner-tools', 'stock-sales-tools']) {
      const node = nodes.get(id); if (node && node.parentNode !== account) account.append(node);
    }
    const actions = toolbar.querySelector('.stock-hero-actions');
    const downloads = nodes.get('stock-report-downloads');
    if (downloads && downloads.parentNode !== actions) actions.append(downloads);
    const overview = root.querySelector('.ss-overview-actions');
    if (overview && overview.parentNode !== actions) actions.append(overview);
    const management = toolbar.querySelector('.stock-hero-management');
    const links = nodes.get('stock-sales-link-manager');
    if (links && links.parentNode !== management) management.append(links);
    const context = root.querySelector('.ss-content > .ss-context');
    if (context) toolbar.querySelector('.stock-hero-updated').append(context);
    win.AAFSales04Workspace?.restore(root);
    restoreFocus();
  }
  function fallback(root) {
    // A report error must not destroy reload/export controls or a typed link
    // label. Restore their ordinary location; never change hidden or disabled.
    discover(); rememberFocus();
    if (root?.hidden) { retain(root); focus = null; return; }
    const anchor = doc.getElementById('stock-report-access') || root;
    if (!anchor?.parentNode) return;
    for (const id of ids) {
      const node = nodes.get(id); if (node) anchor.before(node);
    }
    restoreFocus();
  }
  function start() {
    if (started) return;
    started = true;
    const style = element('style');
    style.setAttribute('data-stock-hero-style', '');
    style.textContent = `
      #stock-summary .ss-hero[data-stock-hero-unified]{flex-wrap:wrap}
      #stock-summary .ss-sales04-workspace{flex:1 0 100%;min-width:0;padding:12px 0 0;border-top:1px solid #a8c1b7;display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;justify-content:space-between;color:#183e34}
      #stock-summary .ss-sales04-heading{display:grid;grid-template-columns:auto 1fr;gap:3px 8px;align-items:center}
      #stock-summary .ss-sales04-heading strong{font-size:1rem}
      #stock-summary .ss-sales04-tag{font:700 10px/1.2 system-ui;letter-spacing:.06em;background:#234d44;color:white;border-radius:6px;padding:4px 7px}
      #stock-summary .ss-sales04-heading small{grid-column:1/-1;color:#415d55;font-size:.8rem}
      #stock-summary .ss-sales04-shortcuts{display:flex;gap:6px;flex-wrap:wrap;min-width:0}
      #stock-summary .ss-sales04-shortcuts button{font-family:inherit;font-size:.8125rem;font-weight:600;line-height:1.4;border:1px solid #9bb8ac;border-radius:20px;color:#143e32;background:linear-gradient(160deg,#fff,#eef5f1);padding:7px 12px;cursor:pointer}
      #stock-summary .ss-sales04-shortcuts button:focus-visible{outline:2px solid #08785f;outline-offset:2px}
      #stock-summary .ss-sales04-workspace>[role="status"]{flex-basis:100%;color:#854019}
      #stock-summary .stock-hero-toolbar{flex:1 0 100%;min-width:0;display:grid;grid-template-columns:minmax(280px,1fr) minmax(0,1.25fr);gap:6px 14px;padding-top:11px;border-top:1px solid #b4cbbd;color:#29463a;font-size:.875rem}
      #stock-summary .stock-hero-account,#stock-summary .stock-hero-actions{min-width:0;align-self:start}
      #stock-summary .stock-hero-account:empty,#stock-summary .stock-hero-management:empty,#stock-summary .stock-hero-updated:empty{display:none}
      #stock-summary .stock-hero-actions{display:flex;justify-content:flex-end;align-items:center;gap:6px 8px;flex-wrap:wrap}
      #stock-summary .stock-hero-toolbar #stock-owner-tools,#stock-summary .stock-hero-toolbar #stock-sales-tools{margin:0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;gap:8px 12px;color:inherit;font-size:.875rem}
      #stock-summary .stock-hero-toolbar #stock-owner-state,#stock-summary .stock-hero-toolbar #stock-sales-state{flex:1 1 170px;font-size:.875rem;min-width:0}
      #stock-summary .stock-hero-toolbar #stock-owner-message:empty,#stock-summary .stock-hero-toolbar #stock-sales-message:empty,#stock-summary .stock-hero-toolbar #stock-excel-status:empty{display:none}
      #stock-summary .stock-hero-toolbar #stock-owner-message,#stock-summary .stock-hero-toolbar #stock-sales-message{font-size:.8125rem}
      #stock-summary .stock-hero-toolbar #stock-owner-plan-tools{width:auto;flex:0 1 auto;order:3}
      #stock-summary .stock-hero-toolbar #stock-owner-plan-tools[open]{flex-basis:100%}
      #stock-summary .stock-hero-toolbar #stock-owner-plan-tools>summary{font-size:.875rem;padding:5px 0}
      #stock-summary .stock-hero-toolbar #stock-report-downloads{width:auto;max-width:100%;margin:0;gap:8px;justify-content:flex-start;flex:0 1 auto}
      #stock-summary .stock-hero-toolbar #stock-excel-status{flex-basis:100%;order:3;text-align:left;font-size:.8125rem;max-width:42rem}
      #stock-summary .stock-hero-toolbar :is(#stock-report-downloads button,#stock-report-downloads a,.ss-overview-actions button){font-family:inherit;font-size:.875rem;line-height:1.4;padding:6px 9px;border-radius:7px;white-space:normal}
      #stock-summary .stock-hero-toolbar .ss-overview-actions{gap:8px}
      #stock-summary .stock-hero-toolbar #stock-sales-link-manager{max-width:none!important;width:auto!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;font-size:.875rem!important;color:inherit!important}
      #stock-summary .stock-hero-toolbar #stock-sales-link-manager>summary{cursor:pointer;padding:5px 0;font-size:.875rem}
      #stock-summary .stock-hero-toolbar #stock-sales-link-manager p{font-size:.875rem;line-height:1.6;color:inherit}
      #stock-summary .stock-hero-toolbar #stock-sales-link-manager :is(input,textarea){max-width:100%;box-sizing:border-box}
      #stock-summary .stock-hero-toolbar .ss-context{margin:0;padding:5px 0;border:0;background:transparent;box-shadow:none;font-size:.8125rem;color:#52675c;display:block}
      #stock-summary .stock-hero-updated{text-align:right;align-self:start}
      #stock-summary .stock-hero-management:has(> #stock-sales-link-manager[open]){grid-column:1/-1}
      #stock-summary .stock-hero-toolbar [hidden]{display:none!important}
      #stock-summary .ss-overview-header:empty{display:none}
      #stock-summary .ss-live-sales-items{display:grid;gap:7px;margin-top:7px}
      #stock-summary .ss-live-sales-item{display:grid;gap:3px;padding:8px;border:1px solid #d4e2da;border-radius:6px;background:#ffffffb3;font-size:.875rem;overflow-wrap:anywhere}
      #stock-summary [data-live-sales-detail]>summary{cursor:pointer;padding:5px 0;font-size:.875rem;font-weight:600}
      #stock-summary [data-live-sales-detail] [data-live-sales-detail]{margin-left:9px}
      @media(max-width:1050px){#stock-summary .stock-hero-toolbar{grid-template-columns:minmax(0,1fr)}#stock-summary .stock-hero-actions{justify-content:flex-start}#stock-summary .stock-hero-updated{text-align:left}}
      @media print{[data-stock-hero-toolbar],[data-stock-hero-parking]{display:none!important}}
    `;
    doc.head.append(style);
    restore(doc.getElementById('stock-summary'));
  }
  return {start, retain, restore, fallback};
});

