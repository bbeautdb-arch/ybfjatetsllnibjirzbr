/* Owner-only meeting surface. Same-origin iframe uses the existing portal
   loader/session boundary; no token or business ledger is sent to a frame.
   Only four unsaved estimate controls can seed the replacement cost display. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else if(root?.document){
    const boot=()=>api.createStockSalesMeeting(root).start();
    if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  }
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const API='https://aaf-grade-insight-2569.bbeautybbsoraai.chatgpt.site/api/aaf/portal/session';
  const PAGE='sales_month_summary.html';
  const STYLE=`
  #stock-sales-meeting{width:100%;max-width:none;margin:0 auto 16px;border:1px solid #b9d2ca;border-radius:14px;background:#f5faf8;overflow:clip;color:#193442;font:14px/1.5 system-ui,sans-serif}
  #stock-sales-meeting[hidden],#stock-sales-meeting [hidden]{display:none!important}
  #stock-sales-meeting summary{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;cursor:pointer;font-size:16px;font-weight:700;list-style:none}
  #stock-sales-meeting summary::-webkit-details-marker{display:none}
  #stock-sales-meeting summary::after{content:'−';font-size:20px;font-weight:500}
  #stock-sales-meeting:not([open]) summary::after{content:'+'}
  #stock-sales-meeting .stock-meeting-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:0 16px 10px}
  #stock-sales-meeting button{font:inherit;border:1px solid #a9c2ba;border-radius:7px;padding:7px 11px;background:white;color:#185e4c;cursor:pointer}
  #stock-sales-meeting button:disabled{opacity:.55;cursor:default}
  #stock-sales-meeting .stock-meeting-status{flex:1;min-width:180px;color:#596e68;font-size:13px}
  #stock-sales-meeting iframe{display:block;width:100%;height:980px;min-height:900px;border:0;background:#edf3f5}
  #stock-sales-meeting:fullscreen{max-width:none;height:100vh;margin:0;border-radius:0;overflow:auto}
  #stock-sales-meeting:fullscreen iframe{height:calc(100vh - 106px);min-height:400px}
  #stock-sales-meeting.stock-meeting-expanded{max-width:none}
  #stock-sales-meeting.stock-meeting-expanded iframe{height:90vh;min-height:900px}
  body[data-aaf-unified-production="v1"] [data-all-production-summary="planning-estimate"]{display:none!important}
  @media(max-width:760px){#stock-sales-meeting summary{padding:10px 12px}#stock-sales-meeting .stock-meeting-toolbar{padding:0 12px 10px}#stock-sales-meeting iframe{height:900px}}
  `;
  function createStockSalesMeeting(env){
    const doc=env.document;
    let host=null,status=null,retry=null,expand=null,frame=null,style=null;
    let started=false,active=true,stopped=false,sequence=0,request=null,poll=null;
    let mountedAuth=null,identityLocked=false,unifiedReady=false,frameDoc=null,liveCardBridgeActive=false;
    const profile=()=>{try{return JSON.parse(env.sessionStorage.getItem('aaf_user')||'null');}catch{return null;}};
    const access=()=>{
      const a=env.AAFStockAccess,u=profile();
      if(!a||typeof a.isShared!=='function'||typeof a.token!=='function'||a.isShared()!==false)return null;
      if(new URLSearchParams(env.location.search||'').get('view')==='sales')return null;
      if(u?.username!=='admin'||u?.role!=='admin')return null;
      const token=a.token();return typeof token==='string'&&token?token:null;
    };
    const element=(tag,className,text)=>{const el=doc.createElement(tag);if(className)el.className=className;if(text)el.textContent=text;return el;};
    // Presentation-only readiness signal from our same-origin embedded view.
    // Keep the old DOM (including estimate inputs) intact as a safe fallback.
    // This signal never grants authority or carries ledger/session data.
    function syncProductionVisibility(){
      const ready=unifiedReady&&!stopped&&active&&!identityLocked&&frame&&!frame.hidden&&host&&!host.hidden&&mountedAuth!==null&&access()===mountedAuth;
      if(ready)doc.body.setAttribute('data-aaf-unified-production','v1');
      else doc.body.removeAttribute('data-aaf-unified-production');
    }
    function productionReady(event){
      if(event.target!==frame||event.detail?.version!=='v1'||typeof event.detail.ready!=='boolean')return;
      unifiedReady=event.detail.ready;syncProductionVisibility();
    }
    function clearLiveCards(reason){
      if(liveCardBridgeActive)env.AAFStockSummary?.setLiveSalesCards?.({schemaVersion:'aaf-sales-current-stock-cards-v1',available:false,complete:false,reason});
    }
    function syncLiveCards(){
      if(!liveCardBridgeActive)return;
      if(stopped||!active||doc.hidden||identityLocked||!frame||frame.hidden||!host||host.hidden||mountedAuth===null||access()!==mountedAuth){
        clearLiveCards('พักการอ่านข้อมูลขาย · รอยืนยันเซสชันเดิม ไม่แสดงยอดเก่าหรือเดือนอื่นแทน');return;
      }
      try{
        // Explicit same-origin read-only API from our own verified frame. No
        // document text scraping, credentials, postMessage or source writes.
        const view=frame.contentWindow,childDoc=view?.document;
        if(!childDoc||view.location.origin!==env.location.origin)throw Error('frame origin');
        if(frameDoc!==childDoc){frameDoc?.removeEventListener('aaf-sales-stock-cards-changed',syncLiveCards);frameDoc=childDoc;frameDoc.addEventListener('aaf-sales-stock-cards-changed',syncLiveCards);}
        const getter=view.AAFSalesDashboard?.getStockCardProjection;
        if(typeof getter!=='function'){clearLiveCards('กำลังรอชุดยอดขายสดจากหน้าประชุม · ไม่ใช้ยอดเก่าแทน');return;}
        const projection=getter();
        env.AAFStockSummary?.setLiveSalesCards?.(projection);
      }catch{clearLiveCards('ยังอ่านชุดยอดขายสดจากหน้าประชุมไม่ได้ · สต๊อกและร่างเดิมไม่เปลี่ยน');}
    }
    function seedProductionEstimates(target){
      const settings={};
      for(const key of ['woodPricePerTonne','dailyCapacitySheets','fuelPricePerTonne','fuelTonnesPerDay']){
        const field=doc.querySelector?.('[data-all-production-summary="planning-estimate"] [data-production-setting="'+key+'"]');
        if(field&&typeof field.value==='string')settings[key]=field.value;
      }
      if(Object.keys(settings).length)target.setAttribute('data-production-estimate-settings',JSON.stringify(settings));
    }
    // Bounded, synchronous requests from our verified same-origin meeting.
    // Do not expose row details, tokens, settings, editors or write methods.
    function warehouseAllowed(){
      try{return Boolean(active&&!stopped&&!identityLocked&&!doc.hidden&&host&&!host.hidden&&frame&&!frame.hidden&&mountedAuth!==null&&access()===mountedAuth&&frame.contentWindow?.location.origin===env.location.origin);}
      catch{return false;}
    }
    function warehouseRequest(event){
      if(event.target!==frame||event.detail?.version!=='v1'||!warehouseAllowed())return;
      const read=()=>{
        if(!warehouseAllowed())return null;
        const s=env.AAFStockSummary?.getSavedFreeSummary?.(),d=event.detail;
        return s&&s.reportDate===d.reportDate&&s.revision!=null&&d.revision!=null&&String(s.revision)===String(d.revision)?s:null;
      };
      if(event.type==='aaf-stock-free-summary-request'){
        if(typeof event.detail.receive==='function')event.detail.receive(read());
        return;
      }
      const navigate=()=>{if(!read())return;const el=doc.getElementById('stock-summary')?.querySelector?.('[data-warehouse-thickness-table]');if(el){el.focus({preventScroll:true});el.scrollIntoView({block:'start'});}};
      if(doc.fullscreenElement===host&&doc.exitFullscreen)Promise.resolve(doc.exitFullscreen()).then(navigate,()=>{});else navigate();
    }
    function warehouseChanged(){
      if(!warehouseAllowed()||typeof env.CustomEvent!=='function')return;
      frame.dispatchEvent(new env.CustomEvent('aaf-stock-free-summary-changed'));
    }
    // Read-only navigation within the authenticated meeting we already mounted.
    // Click only its existing category tab. Do not change its month/search,
    // clear filters, obtain another session, reload the iframe, or edit a row.
    function salesViewRequest(event){
      const button=event.target,card=button?.closest?.('[data-live-sales-card="v1"]'),kind=button?.dataset?.stockCardNavigate,
        receive=event.detail?.receive,category=kind==='sold'?'waiting':kind==='reserved'?'negotiation':null;
      if(typeof receive!=='function'||!category||card?.dataset?.stockCard!==kind||!doc.getElementById('stock-summary')?.contains?.(button))return;
      const fail=message=>receive({ok:false,message});
      if(!warehouseAllowed())return fail('หน้าประชุมยังไม่พร้อมในสิทธิ์บัญชีนี้ · ไม่ได้เปลี่ยนข้อมูล');
      try{
        const view=frame.contentWindow,child=view.document,api=view.AAFSalesDashboard,month=card.dataset.orderHeaderMonth;
        if(!api?.isAAFVerified?.()||api.getMonth?.()!==month)return fail('เดือนในหน้าประชุมไม่ตรงกับกล่องปัจจุบัน · คงเดือนและร่างเดิมไว้');
        const p=api.getStockCardProjection?.(),source=p?.proof?.source,hash=p?.proof?.projectionChecksum;
        if(p?.available!==true||p.month!==month||source?.mode!=='live'||source.connectorVerified!==true||
           !hash||hash!==card.dataset.projectionChecksum||source.capturedAt!==card.dataset.sourceCapturedAt)return fail('ข้อมูลหน้า 09 ไม่ตรงกับกล่องที่กด · รอให้กล่องรับข้อมูลชุดเดียวกัน');
        const scope=kind==='sold'?p.groups?.confirmed?.vessel:p.groups?.negotiation;
        if(!scope?.rows?.length)return fail(p.complete?'เดือนนี้ไม่มีรายการในหมวดนี้':'ยังไม่มีรายการที่ยืนยันได้ในหมวดนี้ · ข้อมูลบางส่วน');
        const target=()=>child.querySelector('#results [data-category-id="'+category+'"]'),
          getTab=()=>child.querySelector('#category-tabs button[data-category="'+category+'"]');
        const dirty=child.querySelector('.is-dirty,.is-conflict,[aria-busy="true"],dialog[open],.meeting-pointer-active');
        let tab=getTab();if(!tab||tab.disabled)return fail('ยังเปิดหมวดขายไม่ได้ · คงร่างและการเลือกเดิมไว้');
        if(tab.getAttribute('aria-pressed')!=='true'){
          if(dirty)return fail('มีร่าง งานที่กำลังบันทึก หรือหน้าต่างเปิดในหน้าประชุม · ยังไม่สลับหมวด');
          const filtered=!!child.getElementById('search')?.value||!['','all'].includes(child.getElementById('thickness-filter')?.value||'')||child.querySelector('.meeting-filter-button.is-filtered');
          if(filtered&&!target())return fail('ตัวกรองปัจจุบันอาจซ่อนรายการ · คงตัวกรองและหมวดเดิมไว้');
          tab.click();
        }
        const section=target(),after=getTab();
        if(!warehouseAllowed()||api.getMonth?.()!==month||after?.getAttribute('aria-pressed')!=='true'||!section)return fail('ไม่พบรายการหมวดนี้ในมุมมองปัจจุบัน · ไม่ได้ล้างตัวกรอง');
        host.open=true;const heading=section.querySelector?.('h2')||section;
        heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true});heading.scrollIntoView({block:'start',inline:'nearest',behavior:'auto'});
        receive({ok:true});
      }catch{return fail('ยังเปิดหมวดในหน้าประชุมที่ยืนยันสิทธิ์ไม่ได้ · คงร่างเดิมไว้');}
    }
    function build(){
      if(host)return;
      style=element('style');style.textContent=STYLE;doc.head.append(style);
      host=element('details');host.id='stock-sales-meeting';host.open=true;
      host.setAttribute('aria-label','ประชุมติดตามยอดการขาย');
      const summary=element('summary','','ประชุมติดตามยอดการขาย');
      const toolbar=element('div','stock-meeting-toolbar');
      status=element('span','stock-meeting-status');status.setAttribute('role','status');
      retry=element('button','','ตรวจสิทธิ์อีกครั้ง');retry.type='button';retry.hidden=true;retry.addEventListener('click',()=>verify({reconnect:true}));
      expand=element('button','','ขยายเต็มจอ');expand.type='button';expand.disabled=true;
      expand.addEventListener('click',async()=>{
        if(!frame||frame.hidden)return;
        host.open=true;
        if(doc.fullscreenElement===host&&doc.exitFullscreen){await doc.exitFullscreen();return;}
        try{if(host.requestFullscreen){await host.requestFullscreen();return;}}catch{}
        host.classList.toggle('stock-meeting-expanded');
      });
      toolbar.append(status,retry,expand);host.append(summary,toolbar);
      const downloads=doc.getElementById('stock-report-downloads'),stock=doc.getElementById('stock-summary');
      // Downloads may already live in the consolidated report hero. Mount the
      // meeting before the report, never inside its replaceable render subtree.
      const anchor=stock?.contains?.(downloads)?stock:downloads||stock;
      if(anchor)anchor.before(host);else doc.body.prepend(host);
    }
    function conceal(message,{hideHost=false}={}){
      if(frame)frame.hidden=true;
      if(host){host.hidden=hideHost;status.textContent=message;retry.hidden=hideHost;expand.disabled=true;}
      syncProductionVisibility();
      clearLiveCards(message);
    }
    function cancelRequest(){sequence++;if(request){request.abort();request=null;}}
    function stopPoll(){if(poll!==null){env.clearInterval(poll);poll=null;}}
    function startPoll(){if(poll===null&&!stopped&&active)poll=env.setInterval(()=>{if(!doc.hidden)verify();},30000);}
    async function verify({reconnect=false}={}){
      if(stopped||!active||doc.hidden)return;
      const auth=access();
      if(!auth){cancelRequest();if(mountedAuth!==null)identityLocked=true;conceal('บัญชีหรือสิทธิ์เปลี่ยน · เก็บหน้าร่างเดิมไว้ แต่ไม่แสดงข้อมูล',{hideHost:true});return;}
      build();host.hidden=false;liveCardBridgeActive=true;
      if(mountedAuth!==null&&auth!==mountedAuth)identityLocked=true;
      if(identityLocked&&!reconnect){cancelRequest();conceal('เซสชันเปลี่ยน · เข้าสู่ระบบ AAF แล้วกดตรวจสิทธิ์อีกครั้ง ร่างเดิมยังอยู่');return;}
      if(request)return;
      const generation=++sequence,controller=new env.AbortController();request=controller;
      const timeout=env.setTimeout(()=>controller.abort(),15000);retry.disabled=true;
      if(!frame)status.textContent='กำลังตรวจสิทธิ์บัญชีเจ้าของ…';
      try{
        const response=await env.fetch(API,{method:'GET',cache:'no-store',headers:{Authorization:'Bearer '+auth},signal:controller.signal});
        const data=await response.json();
        if(stopped||!active||generation!==sequence)return;
        if(access()!==auth){if(frame)identityLocked=true;conceal('บัญชีเปลี่ยนระหว่างโหลด · ไม่แสดงผลจากเซสชันเดิม',{hideHost:!access()});return;}
        if(!response.ok||data?.ok!==true||data.user?.username!=='admin'||data.user?.role!=='admin'){
          conceal('ยังยืนยันสิทธิ์เจ้าของไม่ได้ · หน้าสต๊อกและร่างเดิมไม่เปลี่ยน');return;
        }
        if(!frame){
          frame=element('iframe');frame.title='ประชุมติดตามยอดการขาย';frame.referrerPolicy='no-referrer';frame.src=PAGE;frame.loading='eager';
          seedProductionEstimates(frame);
          frame.addEventListener('aaf-unified-production-ready',productionReady);
          frame.addEventListener('aaf-stock-free-summary-request',warehouseRequest);
          frame.addEventListener('aaf-stock-free-table-request',warehouseRequest);
          doc.addEventListener('aaf-warehouse-table-updated',warehouseChanged);
          frame.addEventListener('load',syncLiveCards);
          host.append(frame);
        }
        // Only an explicit retry may rebind an existing draft frame after an
        // identity change, and only after fresh literal-owner server proof.
        mountedAuth=auth;identityLocked=false;
        frame.hidden=false;retry.hidden=true;expand.disabled=false;status.textContent='';
        syncProductionVisibility();
        syncLiveCards();
      }catch{
        if(!stopped&&active&&generation===sequence)conceal('ตรวจสิทธิ์ไม่ได้ชั่วคราว · เก็บร่างไว้ กดตรวจสิทธิ์อีกครั้งได้');
      }finally{
        env.clearTimeout(timeout);if(request===controller)request=null;if(retry)retry.disabled=false;
      }
    }
    const pagehide=()=>{active=false;cancelRequest();stopPoll();conceal('พักหน้าประชุมขาย · รอตรวจสิทธิ์เมื่อกลับมา');};
    const pageshow=()=>{if(stopped)return;active=true;startPoll();verify();};
    const visibility=()=>{if(!doc.hidden)verify();else clearLiveCards('พักหน้าต่าง · จะตรวจยอดขายสดอีกครั้งเมื่อกลับมา');};
    const online=()=>verify();
    const offline=()=>{cancelRequest();conceal('เครือข่ายไม่พร้อม · เก็บร่างไว้ รอตรวจสิทธิ์อีกครั้ง');};
    return Object.freeze({
      start(){if(started||stopped)return;started=true;doc.addEventListener('aaf-stock-sales-view-request',salesViewRequest);env.addEventListener('pagehide',pagehide);env.addEventListener('pageshow',pageshow);env.addEventListener('online',online);env.addEventListener('offline',offline);doc.addEventListener('visibilitychange',visibility);startPoll();verify();},
      refresh:verify,
      destroy(){if(stopped)return;stopped=true;doc.removeEventListener('aaf-stock-sales-view-request',salesViewRequest);cancelRequest();stopPoll();syncProductionVisibility();clearLiveCards('หยุดอ่านหน้าประชุมขาย · สต๊อกเดิมไม่เปลี่ยน');frameDoc?.removeEventListener('aaf-sales-stock-cards-changed',syncLiveCards);doc.removeEventListener('aaf-warehouse-table-updated',warehouseChanged);frame?.removeEventListener('aaf-stock-free-summary-request',warehouseRequest);frame?.removeEventListener('aaf-stock-free-table-request',warehouseRequest);frame?.removeEventListener('load',syncLiveCards);frame?.removeEventListener('aaf-unified-production-ready',productionReady);env.removeEventListener('pagehide',pagehide);env.removeEventListener('pageshow',pageshow);env.removeEventListener('online',online);env.removeEventListener('offline',offline);doc.removeEventListener('visibilitychange',visibility);host?.remove();style?.remove();},
    });
  }
  return {createStockSalesMeeting};
});


