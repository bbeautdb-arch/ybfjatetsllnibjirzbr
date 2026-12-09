/* Presentation only: retain the original report/controller nodes and price
   editor. Existing controllers still own permissions, drafts and all saves. */
(function(factory){
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports={createStockDeclutter:factory};
  else if(typeof window!=='undefined'){
    window.AAFStockDeclutter=factory(window);window.AAFStockDeclutter.start();
  }
})(function createStockDeclutter(win){
  'use strict';
  const doc=win.document,hostSelector='[data-stock-price-panel-host]',hideAttribute='data-stock-declutter-hide';
  let priceHost=null,observer=null,started=false,queued=false,legacyShown=false,controls=null;
  const hidden=node=>{for(let current=node;current;current=current.parentElement){if(current.hidden||current.getAttribute?.('aria-hidden')==='true'||current.classList?.contains('hidden'))return true;}return false;};
  const rootFor=given=>given?.id==='stock-summary'?given:doc.getElementById('stock-summary');
  const mark=(node,value)=>{if(!node)return;if(value){if(node.getAttribute(hideAttribute)!==value)node.setAttribute(hideAttribute,value);}else if(node.hasAttribute(hideAttribute))node.removeAttribute(hideAttribute);};
  function getPriceHost(given){
    const root=rootFor(given);if(!root)return null;
    // The original node may be parked with owner tools outside the report by
    // its existing retain/fallback flow. Return that exact node, not a clone.
    if(priceHost?.ownerDocument===doc)return priceHost;
    priceHost=root.querySelector(hostSelector)||null;return priceHost;
  }
  function ownerMenu(root){
    const owner=doc.getElementById('stock-owner-tools'),menu=doc.getElementById('stock-owner-plan-tools');
    return root?.isConnected&&!hidden(root)&&owner?.contains(menu)&&!hidden(owner)&&!hidden(menu)?menu:null;
  }
  function recoveryControl(menu){
    if(!controls){
      controls=doc.createElement('div');controls.setAttribute('data-stock-declutter-controls','');controls.setAttribute('data-html2canvas-ignore','');
      const button=doc.createElement('button');button.type='button';button.setAttribute('data-stock-declutter-reveal','');
      button.addEventListener('click',()=>{legacyShown=!legacyShown;restore(rootFor());});controls.append(button);
    }
    if(controls.parentNode!==menu)menu.append(controls);
    const button=controls.querySelector('[data-stock-declutter-reveal]'),text=legacyShown?'ซ่อนรายการขายเดิมและท้ายรายงาน':'ดูรายการขายเดิมและท้ายรายงาน';
    if(button.textContent!==text)button.textContent=text;
    if(button.getAttribute('aria-pressed')!==String(legacyShown))button.setAttribute('aria-pressed',String(legacyShown));
  }
  function movePrice(menu,root){
    const panel=getPriceHost(root);if(!panel||panel.id==='stock-mail-prices'||panel.parentNode===menu)return;
    const active=doc.activeElement,focused=panel.contains(active)?active:null;
    // Moving an actively edited field into a closed menu would hide the draft
    // and steal the caret. Wait for normal focus-out rather than opening it.
    if(focused&&menu.tagName==='DETAILS'&&!menu.open)return;
    const selection=focused&&typeof focused.selectionStart==='number'?{start:focused.selectionStart,end:focused.selectionEnd,direction:focused.selectionDirection}:null;
    menu.append(panel);
    if(focused?.isConnected&&!hidden(focused)&&(!doc.activeElement||doc.activeElement===doc.body||doc.activeElement===doc.documentElement||doc.activeElement===focused)){
      focused.focus?.({preventScroll:true});if(selection)try{focused.setSelectionRange(selection.start,selection.end,selection.direction);}catch(_){/* numeric inputs do not expose text selection */}
    }
  }
  function restore(given){
    const root=rootFor(given);if(!root||!root.isConnected)return;
    for(const node of root.querySelectorAll('.ss-overview-footer'))mark(node,'overview-footer');
    for(const node of root.querySelectorAll('.ss-reservation-help'))mark(node,'reservation-help');
    for(const node of root.querySelectorAll('.ss-section-title')){
      const first=node.firstElementChild;
      if(first?.tagName==='SPAN'&&first.textContent.trim()==='01')mark(node,'section01-title');
    }
    const menu=ownerMenu(root);
    for(const node of root.querySelectorAll('.ss-sales-block'))mark(node,menu&&!legacyShown?'owner-legacy-sales':null);
    for(const node of root.querySelectorAll('.ss-footer'))mark(node,menu&&!legacyShown?'owner-report-footer':null);
    if(menu){recoveryControl(menu);movePrice(menu,root);}
  }
  function schedule(){
    if(!started||queued)return;queued=true;
    const callback=()=>{queued=false;if(started)restore(rootFor());};
    if(typeof win.queueMicrotask==='function')win.queueMicrotask(callback);else Promise.resolve().then(callback);
  }
  function start(){
    if(started)return;started=true;restore(rootFor());
    if(typeof win.MutationObserver==='function'){
      observer=new win.MutationObserver(schedule);observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
    }
    doc.addEventListener('focusout',schedule);
  }
  function stop(){started=false;observer?.disconnect();observer=null;doc.removeEventListener('focusout',schedule);}
  return {start,stop,restore,getPriceHost};
});
