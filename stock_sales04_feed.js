/* Sales04 only. No source writes, persisted rows, shared login or credentials in URLs. */
(function (win) {
  'use strict';
  const api='https://aaf-grade-insight-2569.bbeautybbsoraai.chatgpt.site/api/aaf/stock?view=';
  const dateMonth=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,7);
  const listeners=new Set();
  let access=null,ui=null,session=null,abort=null,epoch=0,timer=null,lastGate=0,accountKey=null,checking=false;
  let state={state:'pending',month:dateMonth(),reason:'เชื่อมบัญชีฝ่ายขายของคุณเพื่ออ่านหน้า 09',groups:null},meeting=null;
  function draw(){if(access){
    const slot=win.document.getElementById('stock-sales04-meeting-slot');
    if(slot&&win.AAFSales04MeetingUI){if(!ui)ui=win.AAFSales04MeetingUI.create(win.document,slot,connect,disconnect,refresh);ui.update(state,meeting);}
  }for(const fn of listeners)fn(state);}
  function pending(reason,connected=false){state={state:'pending',month:dateMonth(),reason,capturedAt:null,groups:null,connected};meeting=null;draw();}
  function halt(){epoch++;lastGate=0;checking=false;abort?.abort();abort=null;session?.close();session=null;win.clearInterval(timer);timer=null;}
  function disconnect(){halt();pending('เชื่อมบัญชีฝ่ายขายของคุณเพื่ออ่านหน้า 09');}
  function refresh(){
    if(!session||!access||accountKey!==win.AAFStockAccess?.token()||state.month!==dateMonth()||Date.now()-lastGate>95000){disconnect();return;}
    session.refresh?.();
  }
  function clear(){halt();access=null;accountKey=null;meeting=null;ui?.clear();ui=null;pending('รอยืนยันสิทธิ์หน้าสต๊อก');}
  async function read(view,signal,key){
    const response=await win.fetch(api+view,{headers:{Authorization:'Bearer '+key},signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Object.assign(Error('stock read'),{status:response.status});
    return response;
  }
  async function connect(email,password){
    if(!access)return;halt();abort=new AbortController();
    const g=epoch,a=access,key=accountKey,m=dateMonth(),signal=abort.signal;
    const same=()=>g===epoch&&a===access&&!!key&&win.AAFStockAccess?.token()===key&&dateMonth()===m&&!signal.aborted;
    if(!same()){disconnect();return;}
    function fail(message){if(g===epoch){halt();pending(message);}}
    async function check(){
      const res=await read('sales04MeetingAccess',signal,key),v=await res.json();
      if(!same()||!v?.ok||v.version!==1||v.reportDate!==a.reportDate||v.revision!==a.revision)throw Object.assign(Error('report changed'),{status:409});
      lastGate=Date.now();
    }
    const problem=e=>[401,403].includes(e?.status)?'สิทธิ์อ่านรายงานหมดอายุ · เปิด Stock โรงงาน จากเมนู 04 อีกครั้ง':
      e?.status===409?'รายงานคลังเปลี่ยนแล้ว · ตรวจร่างก่อนเปิดเมนู 04 ในแท็บใหม่':null;
    let moduleURL;
    try{
      pending('กำลังตรวจสิทธิ์อ่านหน้า 09 และรายงานคลัง');
      await check();
      const script=await read('sales04MeetingModule',signal,key);
      if(!/^text\/javascript\b/i.test(script.headers.get('content-type')||''))throw Error('ยังอ่านตัวคำนวณหน้า 09 รุ่นปัจจุบันไม่ได้');
      const source=await script.text();if(!same())return;
      moduleURL=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      const [logic,native]=await Promise.all([import(moduleURL),import('./stock_sales04_native.js?v=20261213-stock-layout-v3')]);
      if(!same())return;
      const current=()=>same()&&Date.now()-lastGate<=95000;
      let candidate=null,paused=false;
      async function heartbeat(){
        if(!current()){fail('ต้องยืนยันเดือนและสิทธิ์อีกครั้ง');return;}
        if(checking)return;
        checking=true;
        const previousGate=lastGate;
        try{
          await check();
          if(!same())return;
          if(Date.now()-previousGate>95000){fail('ต้องยืนยันเดือนและสิทธิ์อีกครั้ง');return;}
          if(paused){paused=false;session?.recheck?.();}
        }catch(e){
          if(g!==epoch)return;
          const reason=problem(e);
          if(reason||!current()||!session||!(e?.name==='TypeError'||e?.status===429||e?.status>=500)){
            fail(reason||'ยังยืนยันสิทธิ์อ่านรายงานส่วนกลางไม่ได้ · กรุณาเชื่อมใหม่');return;
          }
          // A transient outage is not a logout. Hide all numbers until BOTH
          // the original stock binding and a new source snapshot are proven.
          paused=true;candidate=null;session.pause?.();
          pending('เครือข่ายสะดุด · กำลังตรวจสิทธิ์คลังและหน้า 09 อีกครั้ง',true);
        }finally{if(g===epoch)checking=false;}
      }
      timer=win.setInterval(heartbeat,30000);
      signal.addEventListener('abort',()=>{candidate=null;},{once:true});
      const live=await native.openSales04Native({email,password,month:m,isCurrent:current,signal,getParents:logic.getParents,
        readMonthlyTotals(input){const p=logic.readMeetingProjection({...input,layout:'stock-meeting-v2',warehouse:a.warehouse,revision:a.revision,reportDate:a.reportDate});candidate=p.meeting;return p.totals;},
        onState(v){
          if(!same())return;
          if(v.status==='error'){fail(v.message||'ยังอ่านหน้า 09 ไม่ได้');return;}
          if(paused||!current())return;
          if(v.status!=='live'){candidate=null;pending(v.message||'รอยืนยันข้อมูลจากเซิร์ฟเวอร์',!!session);return;}
          const t=v.totals;
          if(t?.month!==m||!t.groups||candidate?.month!==m||t.capturedAt!==candidate.capturedAt||!Array.isArray(candidate.rows)||!['ready','partial'].includes(t.state)){candidate=null;pending('ยังยืนยันรายการกับยอดรวมไม่ได้');return;}
          state={state:t.state==='ready'?'live':'partial',month:m,capturedAt:t.capturedAt,reason:t.state==='partial'?'แสดงเฉพาะรายการที่ยืนยันได้':'',groups:t.groups,connected:true};
          meeting=candidate;candidate=null;state.breakdown=meeting.breakdown;draw();
        }});
      if(!same())live.close();else session=live;
    }catch(e){fail(problem(e)||(e?.name==='AbortError'?'การอ่านถูกยกเลิก':'เชื่อมหน้า 09 ไม่สำเร็จ · ตรวจบัญชี สิทธิ์ และเครือข่ายแล้วลองอีกครั้ง'));}
    finally{password='';if(moduleURL)URL.revokeObjectURL(moduleURL);}
  }
  function setAccess(a){
    if(a?.salesView!==true||!Number.isSafeInteger(a.revision)||!/^\d{4}-\d{2}-\d{2}$/.test(a.reportDate||'')){clear();return;}
    const key=win.AAFStockAccess?.token();
    if(!key){clear();return;}
    if(access?.revision===a.revision&&access?.reportDate===a.reportDate&&accountKey===key)return;
    halt();accountKey=key;access={revision:a.revision,reportDate:a.reportDate,warehouse:a.warehouse};pending('เชื่อมบัญชีฝ่ายขายของคุณเพื่ออ่านรายการและยอดสดจากหน้า 09');
  }
  function mount(host){if(!access||!host)return;draw();
    if(!host.firstElementChild){const b=win.document.createElement('button');b.type='button';b.textContent='ไปที่ประชุมติดตามยอดการขาย';b.addEventListener('click',()=>{const x=win.document.querySelector('#stock-sales04-meeting-slot:not([hidden]) .s04-meeting');if(x){x.open=true;x.focus({preventScroll:true});x.scrollIntoView({block:'start'});}});host.append(b);}
  }
  win.addEventListener('pagehide',()=>{disconnect();});
  win.AAFSales04Feed=Object.freeze({setAccess,clear,mount,subscribe(fn){listeners.add(fn);fn(state);return()=>listeners.delete(fn);},openCategory(id){
    if(!access)return false;
    if(accountKey!==win.AAFStockAccess?.token()){clear();return false;}
    if(state.month!==dateMonth()||(lastGate&&Date.now()-lastGate>95000)){disconnect();return false;}
    return !!(lastGate&&ui?.go(id));
  }});
})(window);
