/* Sales04 presentation. Only public aggregate fields from the native feed
   enter these two cards; the feed owns login and stock remains independent. */
(function(root,factory){
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports={createSales04Workspace:factory};
  else root.AAFSales04Workspace=factory(root);
})(typeof window==='undefined'?null:window,function createSales04Workspace(win){
  'use strict';
  const doc=win.document;
  let access=null,activeRoot=null,nav=null,note=null,status=null,observed=null,observer=null,feedHost=null,feed=null,unsubscribe=null,timer=null,epoch=0,latest=null;
  const rendered=new WeakMap(),now=()=>win.Date?.now?.()??Date.now(),month=()=>new Date(now()+7*3600000).toISOString().slice(0,7);
  const fmt=n=>Number.isFinite(n)?n.toLocaleString('th-TH',{maximumFractionDigits:2}):'—';
  const node=(tag,text,cls)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const measures=['sheets','strips','equivalent25','orders','customers','originalItems'];
  const monthLabel=m=>new Intl.DateTimeFormat('th-TH',{month:'long',year:'numeric',timeZone:'Asia/Bangkok'}).format(new Date(m+'-01T00:00:00+07:00'));
  const quantityKeys=['sheets','strips','equivalent25','sheetEquivalent25','stripEquivalent25'];
  const known=n=>Number.isFinite(n)&&n>=0;
  const agrees=(a,b)=>!known(a)||!known(b)||Math.abs(a-b)<=Math.max(1e-7,Math.abs(b)*1e-10);
  // The meeting is the only source of the split. Never use a subtotal to
  // manufacture a missing headline, or carry details over from a former read.
  function readBreakdown(raw,groups){
    if(!raw)return null;
    const out={};
    for(const key of ['sold','negotiation','loaded','pending','waiting','confirmed']){
      const part=out[key]={};
      for(const field of quantityKeys){
        const v=raw[key]?.[field];part[field]=known(v)?v:null;
      }
      if(known(part.sheetEquivalent25)&&known(part.stripEquivalent25)&&
        !agrees(part.equivalent25,part.sheetEquivalent25+part.stripEquivalent25))return null;
    }
    for(const key of ['sheets','strips','equivalent25']){
      if(!agrees(out.sold[key],groups.confirmed[key])||!agrees(out.negotiation[key],groups.negotiation[key]))return null;
    }
    for(const key of quantityKeys){
      for(const [parent,a,b] of [['sold','loaded','pending'],['pending','waiting','confirmed']]){
        if(known(out[a][key])&&known(out[b][key])&&!agrees(out[parent][key],out[a][key]+out[b][key]))return null;
      }
    }
    return out;
  }
  const pending=why=>({state:'pending',month:month(),reason:why||'เชื่อมบัญชีฝ่ายขายเพื่อดูยอดเดือนนี้',capturedAt:null,groups:null});
  function clean(raw){
    if(!raw||!['live','partial'].includes(raw.state))return pending(typeof raw?.reason==='string'?raw.reason.slice(0,240):null);
    const stamp=Date.parse(raw.capturedAt),m=month();
    if(raw.month!==m||!Number.isFinite(stamp)||stamp>now()||new Date(stamp+7*3600000).toISOString().slice(0,7)!==m)return pending('รอยืนยันยอดหน้า 09 ของเดือนปัจจุบัน');
    if(!raw.groups?.confirmed||!raw.groups?.negotiation)return pending('ยังยืนยันยอดทั้งสองกลุ่มไม่ได้');
    const groups={};let partial=raw.state==='partial';
    for(const kind of ['confirmed','negotiation']){
      groups[kind]={};
      for(const key of measures){const v=raw.groups[kind][key],good=Number.isFinite(v)&&v>=0&&(!['orders','customers','originalItems'].includes(key)||Number.isSafeInteger(v));groups[kind][key]=good?v:null;if(!good)partial=true;}
    }
    const breakdown=readBreakdown(raw.breakdown,groups);
    const mismatch=raw.breakdown!=null&&!breakdown;
    const incomplete=breakdown&&Object.values(breakdown).some(part=>quantityKeys.some(k=>part[k]===null));
    const reason=partial&&typeof raw.reason==='string'?raw.reason.slice(0,240):'';
    return {state:partial||mismatch||incomplete?'partial':'live',month:m,capturedAt:new Date(stamp).toISOString(),groups,breakdown,
      reason:mismatch?'ยอดย่อยไม่ตรงกับยอดรวม · รอตรวจหน้า 09':reason||(incomplete?'ยอดย่อยยังไม่ครบ · — คือยอดที่ยังตรวจไม่ได้':'')};
  }
  const shown=()=>!latest?pending():latest.month===month()?latest:pending('รอยืนยันยอดหน้า 09 ของเดือนปัจจุบัน');
  function line(key,value){
    const row=node('div',undefined,'ss-overview-line ss-overview-row');
    row.append(node('span',key),node('b',value));return row;
  }
  const units=g=>fmt(g.sheets)+' แผ่น'+(g.strips===0?'':' + ไม้แถบ '+fmt(g.strips)+' ชิ้น');
  function appendBreakdown(rows,id,d,expanded,disclosed,printing){
    // Reuse the report's expand/collapse contract without giving its owner
    // controller a second navigation target, or duplicating the headline.
    const sold=id==='sold';
    const compact=node(sold?'details':'div',undefined,'ss-card-overview-wrap');
    const detail=node('div',undefined,'ss-card-detail-content');
    const list=node('div',undefined,'ss-overview-breakdown');list.setAttribute('style','grid-column:1/-1');
    if(sold){
      rows.append(line('โหลดแล้วเดือนนี้',units(d.loaded)),line('ยังไม่โหลดเดือนนี้ · มีเรือ + PI',units(d.pending)));
      compact.open=disclosed;
      compact.append(node('summary','แยกมีเรือ / เปิด PI'),line('มีเรือแล้ว',units(d.waiting)),line('เปิด PI แล้ว',units(d.confirmed)));
      for(const [name,key] of [['มีเรือแล้ว','waiting'],['เปิด PI แล้ว','confirmed']]){
        list.append(line(name,units(d[key])),line('เทียบ 2.5 มม. · '+name,fmt(d[key].equivalent25)+' แผ่นเทียบ'));
      }
    }else{
      const part=d.negotiation;
      compact.append(line('จากแผ่น + ไม้แถบ',fmt(part.sheetEquivalent25)+' + '+fmt(part.stripEquivalent25)));
      list.append(line('เทียบ 2.5 มม. · จากแผ่น',fmt(part.sheetEquivalent25)+' แผ่นเทียบ'),
        line('เทียบ 2.5 มม. · จากไม้แถบ',fmt(part.stripEquivalent25)+' แผ่นเทียบ'));
    }
    if(printing){rows.append(list);return;}
    detail.append(list);detail.hidden=!expanded;compact.hidden=expanded;rows.append(compact,detail);
  }
  function paint(card,id,s,printing=false){
    const sold=id==='sold',group=sold?'confirmed':'negotiation',fingerprint=JSON.stringify([s.state,s.month,s.capturedAt,s.groups?.[group],s.breakdown,s.reason,printing]),old=rendered.get(card);
    if(old?.signature===fingerprint&&old.el.parentElement===card)return;
    const expanded=card.querySelector('.ss-card-detail-content')?.hidden===false;
    const disclosed=card.querySelector('.ss-card-overview-wrap')?.open===true;
    const box=node('div',undefined,'ss-card-overview'),header=node('h3',sold?'ขายเดือนนี้ · ยืนยันแล้ว':'เจรจาจริง · ไม่รวม Forecast');
    const scope=sold?'โหลดแล้ว + มีเรือแล้ว + เปิด PI แล้ว':'เฉพาะใบเจรจาที่ระบุสถานะได้ · ยังไม่ใช่ยอดขายยืนยันหรือยอดกันสต๊อก';
    box.setAttribute('data-sales04-aggregate',group);box.setAttribute('data-source-state',s.state);
    box.append(header,node('small',monthLabel(s.month)+' · '+scope));
    if(!s.groups){
      box.append(node('p','—','ss-overview-quantity'),node('small',s.reason,'ss-overview-warning'));
    }else{
      const b=s.groups[group],q=node('div',undefined,'ss-overview-quantity');q.append(node('strong',fmt(b.sheets)),node('span','แผ่น'));
      if(b.strips!==0)q.append(node('small','ไม้แถบ '+fmt(b.strips)+' ชิ้น'));
      const rows=node('div',undefined,'ss-overview-breakdown'),d=s.breakdown;
      rows.append(line('เทียบ 4×8 หนา 2.5 มม. · รวม',fmt(b.equivalent25)+' แผ่นเทียบ'));
      if(sold&&d)rows.append(line('จากแผ่น + ไม้แถบ',fmt(d.sold.sheetEquivalent25)+' + '+fmt(d.sold.stripEquivalent25)));
      if(!sold&&d)appendBreakdown(rows,id,d,expanded,disclosed,printing);
      rows.append(line('ใบขาย / ลูกค้า / รายการสินค้า',fmt(b.orders)+' / '+fmt(b.customers)+' / '+fmt(b.originalItems)));
      if(sold&&d)appendBreakdown(rows,id,d,expanded,disclosed,printing);
      box.append(q,rows,node('small',(s.state==='partial'?'ยอดบางส่วนที่ตรวจได้':'หน้า 09 สด')+' · '+new Date(s.capturedAt).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}),'ss-overview-basis'));
      if(s.state==='partial'&&s.reason)box.append(node('small',s.reason,'ss-overview-warning'));
    }
    // The saved review is a different (dated) source; name it as such,
    // including when navigation cannot prove the same upper/lower snapshot.
    if(!printing){
      const current=!!s.groups;
      const button=node('button',current?(sold?'ดูรายการมีเรือแล้วในหน้าประชุม':'ดูรายการเจรจาในหน้าประชุม'):(sold?'ดูรายงานที่ตรวจไว้ · ยืนยันที่ยังไม่โหลด':'ดูรายงานที่ตรวจไว้ · เจรจา'),'ss-card-toggle');button.type='button';button.setAttribute('data-html2canvas-ignore','');
      button.addEventListener('click',()=>go(id,card,current));box.append(button);
    }
    card.replaceChildren(box);rendered.set(card,{signature:fingerprint,el:box});
  }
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
    const s=shown();for(const id of ['sold','reserved']){const card=observed.querySelector('[data-stock-card="'+id+'"]');if(card)paint(card,id,s);}
  }
  function focusDestination(target){
    for(let p=target;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
    target.setAttribute('tabindex','-1');
    target.focus({preventScroll:true});target.scrollIntoView({block:'start',inline:'nearest'});
  }
  function go(id,card,current=false){
    if(!access||!visible(activeRoot))return;
    if(id==='sold'||id==='reserved'){
      const r=current?(shown().groups&&feed?.openCategory?.(id==='sold'?'waiting':'negotiation')):win.AAFOrderReview?.openSales04Group?.(id,card?.dataset||{});
      const text=(r===true||r?.ok)?'':r?.message||(current?'ยังเปิดรายการหน้า 09 สดไม่ได้ · ไม่ใช้รายชื่อจากรายงานย้อนหลังแทน':'ยังไม่มีรายการขายที่ตรวจตรงกับกล่องนี้');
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
      const shortcuts=node('details'),title=node('summary','ทางลัดสต๊อกฝ่ายขาย');
      title.setAttribute('style','cursor:pointer;font-weight:600');
      note=node('small');
      const buttons=doc.createElement('div');buttons.className='ss-sales04-shortcuts';
      for(const [key,label] of routes){const button=doc.createElement('button');button.type='button';button.textContent=label;button.addEventListener('click',()=>go(key));buttons.append(button);}
      status=doc.createElement('small');status.hidden=true;status.setAttribute('role','status');
      shortcuts.append(title,buttons);
      feedHost=node('div');feedHost.setAttribute('data-sales04-native-login','');nav.append(shortcuts,note,status,feedHost);
    }
    note.textContent=(access.reportDate?'คลัง ณ '+access.reportDate:'ยังไม่มีวันที่รายงานคลัง')+' · รายงานย้อนหลังแยกจากยอดสด';
    if(nav.parentElement!==hero){hero.append(nav);try{feed?.mount?.(feedHost);}catch{notice('ยังเปิดส่วนเชื่อมบัญชีหน้า 09 ไม่ได้');}}
  }
  function clear(){
    epoch++;unsubscribe?.();unsubscribe=null;if(timer!==null)win.clearInterval?.(timer);timer=null;latest=pending('รอยืนยันสิทธิ์');cardLabels();access=null;try{feed?.clear?.();}catch{}feed=null;notice('');observer?.disconnect();observed=null;nav?.remove();nav=null;feedHost=null;activeRoot?.removeEventListener('click',intercept,true);activeRoot=null;
  }
  function bind(next){
    if(next?.salesView!==true||!Number.isSafeInteger(next.revision)||next.revision<0){clear();return;}
    const reportDate=/^\d{4}-\d{2}-\d{2}$/.test(next.reportDate||'')?next.reportDate:null;
    if(access?.revision===next.revision&&access.reportDate===reportDate&&feed===win.AAFSales04Feed)return;
    const generation=++epoch;unsubscribe?.();unsubscribe=null;latest=null;
    access={revision:next.revision,reportDate,salesView:true};feed=win.AAFSales04Feed??null;cardLabels();
    if(!feed)return;
    // Reset source readiness before subscribing. A late emission belonging
    // to a previous stock binding may not paint the new cards.
    try{
      const binding={...access};
      if(next.warehouse)binding.warehouse=next.warehouse;
      feed.setAccess(binding);
      unsubscribe=feed.subscribe(raw=>{if(generation!==epoch||!access)return;latest=clean(raw);cardLabels();});
    }
    catch{latest=pending('ยังเชื่อมข้อมูลหน้า 09 ไม่สำเร็จ');cardLabels();return;}
    if(typeof unsubscribe!=='function')unsubscribe=null;
    if(feedHost)try{feed.mount(feedHost);}catch{notice('ยังเปิดส่วนเชื่อมบัญชีหน้า 09 ไม่ได้');}
    if(timer===null&&win.setInterval)timer=win.setInterval(()=>{if(latest&&latest.month!==month()){latest=null;cardLabels();}},1000);
  }
  function exportSnapshot(){
    if(!access)return null;const generation=epoch,s=shown(),capturedMonth=month();
    const fingerprint=JSON.stringify(s);
    const valid=()=>generation===epoch&&!!access&&month()===capturedMonth&&JSON.stringify(shown())===fingerprint;
    return {valid,paint(root){
      if(!valid())throw new Error('ข้อมูลหรือสิทธิ์หน้า 09 เปลี่ยนระหว่างสร้างภาพ กรุณาดาวน์โหลดใหม่');
      for(const id of ['sold','reserved']){const card=root.querySelector('[data-stock-card="'+id+'"]');if(card)paint(card,id,s,true);}
    }};
  }
  return {bind,restore,clear,exportSnapshot};
});
