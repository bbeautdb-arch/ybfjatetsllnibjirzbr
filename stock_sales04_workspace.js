/* Sales04 navigation only. This module never reads credentials, sends a
   request, stores report data or mounts the owner-only sales meeting. */
(function(root,factory){
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports={createSales04Workspace:factory};
  else root.AAFSales04Workspace=factory(root);
})(typeof window==='undefined'?null:window,function createSales04Workspace(win){
  'use strict';
  const doc=win.document;
  let access=null,activeRoot=null,nav=null,note=null,status=null,observed=null,observer=null;
  const routes=[
    ['physical','สต๊อกจริง','[data-stock-card="physical"]'],
    ['free','Free แยกความหนา','[data-warehouse-thickness-table]'],
    ['aging','อายุสต๊อก (Aging)','[data-aging-projection]'],
    ['prices','สต๊อกจากเมลและราคา','#stock-mail-prices'],
    ['sales','รายการขายตามเดือน','#stock-order-review-host']
  ];
  const notice=(text)=>{if(status){status.textContent=text||'';status.hidden=!text;}};
  const visible=node=>!!node?.isConnected&&!node.closest('[hidden],[inert],[aria-hidden="true"],[data-stock-declutter-hide]');
  function cardLabels(){
    if(!access||!observed)return;
    for(const [id,group,title,action] of [
      ['sold','confirmed','ขายยืนยันเดือนนี้','ดูรายการยืนยันที่ยังไม่โหลด · มีเรือและเปิด PI'],
      ['reserved','negotiation','เจรจา · ยังไม่ใช่ยอดจองคลัง','ดูรายการที่อยู่ระหว่างเจรจา']
    ]){
      const card=observed.querySelector('[data-stock-card="'+id+'"][data-current-sales-group="'+group+'"]');
      if(!card||card.hasAttribute('data-live-sales-card'))continue;
      for(const h of card.querySelectorAll('h3'))if(h.textContent!==title)h.textContent=title;
      const button=card.querySelector('[data-stock-card-toggle]');
      if(button&&button.getAttribute('aria-expanded')!=='true'&&button.textContent!==action)button.textContent=action;
    }
  }
  function focusDestination(target){
    for(let p=target;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
    target.setAttribute('tabindex','-1');
    target.focus({preventScroll:true});target.scrollIntoView({block:'start',inline:'nearest'});
  }
  function go(id,card){
    if(!access||!visible(activeRoot))return;
    if(id==='sold'||id==='reserved'){
      const r=win.AAFOrderReview?.openSales04Group?.(id,card?.dataset||{});
      const text=r?.ok?'':r?.message||'ยังไม่มีรายการขายที่ตรวจตรงกับกล่องนี้';
      if(card){
        let hint=card.querySelector('[data-sales04-group-status]');
        if(!hint&&text){hint=doc.createElement('small');hint.dataset.sales04GroupStatus='';hint.setAttribute('role','status');hint.className='ss-overview-warning';card.append(hint);}
        if(hint){hint.textContent=text;hint.hidden=!text;}
      }
      return;
    }
    const selector=routes.find(route=>route[0]===id)?.[2];if(!selector)return;
    const target=activeRoot.querySelector(selector);
    if(!visible(target)){notice('ยังไม่มีส่วนนี้ในรายงานที่อ่านได้ · ไม่ใช้ข้อมูลจากหน้าอื่นแทน');return;}
    notice('');focusDestination(target);
  }
  function intercept(ev){
    const b=ev.target?.closest?.('[data-stock-card-toggle]');
    if(!b||!access||!visible(activeRoot)||!activeRoot.contains(b))return;
    const kind=b.dataset.stockCardToggle,card=b.closest('[data-stock-card]');
    if(!card||!['sold','reserved'].includes(kind)||card.hasAttribute('data-live-sales-card'))return;
    // Preserve the in-place close control when the full four-card detail has
    // been opened explicitly from the toolbar.
    if(b.getAttribute('aria-expanded')==='true')return;
    ev.preventDefault();ev.stopPropagation();go(kind,card);
  }
  function restore(host){
    if(!access||!host||!visible(host))return;
    const hero=host.querySelector('.ss-hero');if(!hero)return;
    if(activeRoot!==host){activeRoot?.removeEventListener('click',intercept,true);activeRoot=host;host.addEventListener('click',intercept,true);}
    const cards=host.querySelector('.ss-kpis');
    if(cards!==observed){
      observer?.disconnect();observed=cards;
      if(cards&&win.MutationObserver){observer=new win.MutationObserver(cardLabels);observer.observe(cards,{childList:true,subtree:true});}
    }
    cardLabels();
    if(!nav){
      nav=doc.createElement('nav');nav.className='ss-sales04-workspace';nav.setAttribute('aria-label','เมนู 04 · สต๊อกฝ่ายขาย');nav.setAttribute('data-html2canvas-ignore','');
      const title=doc.createElement('div');title.className='ss-sales04-heading';
      const tag=doc.createElement('span');tag.className='ss-sales04-tag';tag.textContent='SALES / 04';
      const heading=doc.createElement('strong');heading.textContent='สต๊อกสำหรับฝ่ายขาย';
      note=doc.createElement('small');title.append(tag,heading,note);
      const buttons=doc.createElement('div');buttons.className='ss-sales04-shortcuts';
      for(const [key,label] of routes){const button=doc.createElement('button');button.type='button';button.textContent=label;button.addEventListener('click',()=>go(key));buttons.append(button);}
      status=doc.createElement('small');status.hidden=true;status.setAttribute('role','status');
      nav.append(title,buttons,status);
    }
    note.textContent=(access.reportDate?'คลัง ณ '+access.reportDate:'ยังไม่มีวันที่รายงานคลัง')+' · รายการขายใช้ชุดหน้า 09 ที่ตรวจไว้ ไม่ใช่ข้อมูลสด';
    if(nav.parentElement!==hero)hero.append(nav);
  }
  function clear(){
    access=null;notice('');observer?.disconnect();observed=null;nav?.remove();activeRoot?.removeEventListener('click',intercept,true);activeRoot=null;
  }
  function bind(next){
    if(next?.salesView!==true||!Number.isSafeInteger(next.revision)||next.revision<0){clear();return;}
    access={revision:next.revision,reportDate:/^\d{4}-\d{2}-\d{2}$/.test(next.reportDate||'')?next.reportDate:null};
  }
  return {bind,restore,clear};
});
