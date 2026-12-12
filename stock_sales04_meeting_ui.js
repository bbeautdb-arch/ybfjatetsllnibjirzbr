/* Public shell only. Monthly rows are rendered after separate Sales authorization. */
(function (root) {
  'use strict';
  const categories = {all:'ทุกหมวด',loaded:'โหลดแล้ว',waiting:'มีเรือแล้ว',confirmed:'เปิด PI แล้ว',negotiation:'เจรจา',forecast:'Forecast',cancelled:'ยกเลิก',unresolved:'รอตรวจ'};
  const num = new Intl.NumberFormat('th-TH',{maximumFractionDigits:2});
  const quantity = v => typeof v==='number' && Number.isFinite(v) ? num.format(v) : '—';
  const labelMonth = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value||'') ? new Intl.DateTimeFormat('th-TH',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value+'-01T00:00:00Z')) : 'เดือนปัจจุบัน';
  function create(doc,slot,connect,disconnect) {
    let meeting=null,category='all',search='',lastMonth='';
    let formSlot,section,status,controls,body,count,monthTag,accessBox,logoff,tabs,tableWrap;
    function el(tag,cls,txt){const n=doc.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=String(txt);return n;}
    function button(label,onClick){const n=el('button','',label);n.type='button';n.addEventListener('click',onClick);return n;}
    function mount(){
      slot.hidden=false;
      if(section)return;
      section=el('section','s04-meeting');section.setAttribute('aria-label','ประชุมติดตามยอดการขาย');section.tabIndex=-1;
      const style=el('style');style.textContent=`
      #stock-sales04-meeting-slot{width:100%;max-width:unset;margin:0 auto 18px}#stock-sales04-meeting-slot [hidden],#stock-sales04-meeting-slot[hidden]{display:none!important}
      .s04-meeting{font:15px/1.5 system-ui,sans-serif;color:#183b36;background:#fff;border:1px solid #c2d7cf;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px #193d2910}
      .s04-head,.s04-tools{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 18px;padding:13px 18px}
      .s04-head{background:linear-gradient(110deg,#eef7f4,#fafcfb);border-bottom:1px solid #d3e2dc}.s04-head h2{font-size:1.27rem;margin:0;font-weight:750}.s04-head small{color:#4c665e}
      .s04-tools{justify-content:start}.s04-tools input,.s04-auth input{color:#153930;border:1px solid #9ab7ab;border-radius:7px;padding:6px 9px;background:white;font:inherit}
      .s04-meeting button{background:white;color:#174b3d;border:1px solid #afc7bc;border-radius:7px;padding:5px 10px;font:inherit;cursor:pointer}.s04-meeting button[aria-pressed=true],.s04-auth button[type=submit]{color:white;background:#11634f}
      .s04-meeting :focus-visible{outline:2px solid #157463;outline-offset:2px}.s04-status{margin:0;padding:8px 18px;color:#416157}.s04-status[data-state=partial],.s04-status[data-state=error]{color:#8a4a15}
      .s04-auth{margin:0 18px 12px}.s04-auth summary{font-weight:650;cursor:pointer}.s04-auth form,.s04-tabs{display:flex;align-items:center;flex-wrap:wrap;gap:7px;margin-top:6px}
      .s04-scroll{max-height:57vh;overflow:auto}.s04-grid{border-collapse:separate;border-spacing:0;width:100%;font-size:14px}.s04-grid th,.s04-grid td{padding:7px 12px;text-align:left;border-bottom:1px solid #dce7e1}.s04-grid thead th{position:sticky;top:0;background:#eaf3ef;color:#34584b;z-index:1}.s04-grid td:nth-last-child(-n+2),.s04-grid th:nth-last-child(-n+2){text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.s04-grid tbody tr:nth-child(even){background:#f7faf8}.s04-count{padding:0 18px 8px;color:#4a665d}
      @media(max-width:650px){.s04-head,.s04-tools{padding:10px}.s04-grid{min-width:640px}.s04-auth{margin-left:10px}.s04-grid th,.s04-grid td{padding:5px 7px}}
      `;
      const head=el('div','s04-head'),titles=el('div');titles.append(el('h2','','ประชุมติดตามยอดการขาย'),el('small','','ฝ่ายขาย · ดูข้อมูลจากหน้า 09'));monthTag=el('strong');head.append(titles,monthTag);
      status=el('p','s04-status');status.setAttribute('role','status');
      accessBox=el('details','s04-auth');accessBox.open=true;accessBox.append(el('summary','','เชื่อมบัญชีฝ่ายขายเพื่อดูหน้า 09'));
      formSlot=el('form');formSlot.setAttribute('aria-label','เชื่อมบัญชีหน้า 09');const email=el('input'),password=el('input'),submit=el('button','','เชื่อมหน้า 09');
      email.type='email';email.required=true;email.autocomplete='username';email.placeholder='อีเมลฝ่ายขาย';email.setAttribute('aria-label',email.placeholder);
      password.type='password';password.required=true;password.autocomplete='current-password';password.placeholder='รหัสผ่านฝ่ายขาย';password.setAttribute('aria-label',password.placeholder);submit.type='submit';
      formSlot.addEventListener('submit',async e=>{e.preventDefault();if(submit.disabled)return;submit.disabled=true;const pass=password.value;password.value='';try{await connect(email.value.trim(),pass);}finally{submit.disabled=false;}});formSlot.append(email,password,submit);accessBox.append(formSlot);
      logoff=button('ตัดการเชื่อมต่อหน้า 09',disconnect);logoff.hidden=true;head.append(logoff);
      controls=el('div','s04-tools');tabs=el('div','s04-tabs');tabs.setAttribute('aria-label','หมวดรายการขาย');const finder=el('input');finder.type='search';finder.placeholder='ค้นหาลูกค้า / PI / INV / สเปก';finder.setAttribute('aria-label',finder.placeholder);finder.addEventListener('input',()=>{search=finder.value.trim().toLocaleLowerCase();paint();});controls.append(tabs,finder);
      for(const [id,label] of Object.entries(categories)){const b=button(label,()=>choose(id));b.dataset.group=id;tabs.append(b);}
      count=el('p','s04-count');tableWrap=el('div','s04-scroll');const table=el('table','s04-grid');table.setAttribute('aria-label','รายการประชุมจากหน้า 09');const tr=el('tr');for(const name of ['PI / INV','ลูกค้า · เซลส์','ความหนา / เกรด / ขนาด','สถานะ · ETD','จำนวนจริง','เทียบ 2.5 มม.']){const th=el('th','',name);th.scope='col';tr.append(th);}const thead=el('thead');thead.append(tr);body=el('tbody');table.append(thead,body);tableWrap.append(table);
      section.append(style,head,status,accessBox,controls,count,tableWrap);slot.append(section);
    }
    function choose(id){if(!Object.hasOwn(categories,id))return false;category=id;paint();return true;}
    function paint(){
      if(!body)return;
      const rows=meeting?.rows;controls.hidden=count.hidden=tableWrap.hidden=!Array.isArray(rows);body.replaceChildren();if(!rows)return;
      const subset=rows.filter(r=>(category==='all'||r.category===category)&&(!search||[r.document,r.invoice,r.customer,r.salesperson,r.grade,r.thicknessMm,r.widthMm,r.lengthMm].some(x=>String(x??'').toLocaleLowerCase().includes(search))));
      for(const b of tabs.children){const id=b.dataset.group,n=id==='all'?rows.length:rows.filter(r=>r.category===id).length;b.textContent=categories[id]+' '+num.format(n);b.setAttribute('aria-pressed',String(id===category));}
      count.textContent='แสดง '+num.format(subset.length)+' แถวสินค้า';
      const frag=doc.createDocumentFragment();
      for(const r of subset){const tr=el('tr'),dims=quantity(r.widthMm)+' × '+quantity(r.lengthMm)+' มม.';
        const docRef=[r.document,r.invoice!==r.document?r.invoice:null].filter(Boolean).join(' · ')||'ยังไม่เปิด PI';
        for(const v of [docRef,[r.customer,r.salesperson].filter(Boolean).join(' · ')||'—',quantity(r.thicknessMm)+' มม. / '+(r.grade||'—')+' · '+dims,[categories[r.category]||'รอตรวจ',r.goodsStatus,r.etd?'ETD '+r.etd:''].filter(Boolean).join(' · '),quantity(r.quantity)+' '+(r.unit==='sheet'?'แผ่น':r.unit==='strip'?'ชิ้น':'ไม่ระบุหน่วย'),quantity(r.equivalent25)])tr.append(el('td','',v));frag.append(tr);}body.append(frag);
    }
    function update(state,next){
      mount();meeting=next||null;if(lastMonth&&lastMonth!==state.month){category='all';search='';controls.querySelector('input').value='';}lastMonth=state.month;
      monthTag.textContent=labelMonth(state.month);status.dataset.state=state.state;
      const time=state.capturedAt&&Number.isFinite(Date.parse(state.capturedAt))?new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(state.capturedAt)):'';
      status.textContent=(state.state==='live'?'ข้อมูลสดหน้า 09 · '+time:state.state==='partial'?'ข้อมูลบางส่วนจากหน้า 09 · '+time+' · ':'')+(state.reason||'');
      const connected=!!meeting||state.connected===true;accessBox.hidden=connected;logoff.hidden=!connected;paint();
    }
    function go(id){
      if(!meeting||!Object.hasOwn(categories,id))return false;
      // A card represents its whole category, independent of a previous search.
      search='';controls.querySelector('input').value='';
      choose(id);tableWrap.scrollTop=0;
      section.focus({preventScroll:true});section.scrollIntoView({block:'start'});return true;
    }
    function clear(){meeting=null;category='all';search='';if(section)section.remove();section=null;body=null;slot.hidden=true;}
    return {update,go,clear};
  }
  root.AAFSales04MeetingUI={create};
})(window);
