/* The Sales04 view shares Stock's meeting layout, never its owner's session
   or editing controls. The protected projector supplies every stock balance. */
(function(root){
  'use strict';
  const categories={all:'ทุกหมวด',loaded:'โหลดแล้ว',waiting:'มีเรือแล้ว',confirmed:'เปิด PI แล้ว',negotiation:'เจรจา',forecast:'Forecast',cancelled:'ยกเลิก',unresolved:'รอตรวจ'};
  const number=new Intl.NumberFormat('th-TH',{maximumFractionDigits:2});
  const qty=n=>Number.isFinite(n)?number.format(n):'—';
  const monthName=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m||'')?new Intl.DateTimeFormat('th-TH',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z')):'เดือนปัจจุบัน';
  const when=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')?d.split('-').reverse().join('/'):'—';
  const spec=r=>qty(r.thicknessMm)+' มม. / '+(r.grade||'—');
  const size=r=>qty(r.widthMm)+' × '+qty(r.lengthMm)+' มม.';
  const unit=r=>r.unit==='strip'?'ชิ้น':r.unit==='sheet'?'แผ่น':'รอหน่วย';
  const amounts=m=>qty(m?.sheets)+' แผ่น'+(m?.strips===0?'':' · ไม้แถบ '+qty(m?.strips)+' ชิ้น');
  const matches=(r,term)=>[r.document,r.invoice,r.customer,r.salesperson,r.grade,r.goodsStatus,r.etd,spec(r),size(r)].some(v=>String(v??'').toLocaleLowerCase().replaceAll(',','').includes(term));
  function create(doc,slot,connect,disconnect,refresh){
    let meeting=null,category='all',lastMonth='',section,toolbar,month,status,formBox,logoff,reload,overview,shortage,tools,count,scroll,finder,thickness,tabs;
    function el(tag,cls,txt){
      const n=doc.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=String(txt);return n;
    }
    function button(text,click,cls){const b=el('button',cls,text);b.type='button';b.addEventListener('click',click);return b;}
    function line(label,value){
      const row=el('div','s04-line');row.append(el('span','',label),el('b','',value));return row;
    }
    function mount(){
      slot.hidden=false;if(section)return;
      section=el('details','s04-meeting');section.open=true;section.tabIndex=-1;
      section.setAttribute('aria-label','ประชุมติดตามยอดการขาย');
      const title=el('summary','s04-head');title.append(el('h2','','ประชุมติดตามยอดการขาย'));section.append(title);
      toolbar=el('div','s04-toolbar');status=el('span','s04-status');status.setAttribute('role','status');
      const direct=el('a','s04-direct','เปิด Stock สำหรับเจ้าของ');
      direct.href='login.html?reauth=1&next=stock-direct';direct.target='_blank';direct.rel='noopener noreferrer';
      const expand=button('ขยายเต็มจอ',async()=>{
        if(doc.fullscreenElement===section){await doc.exitFullscreen();return;}
        try{if(section.requestFullscreen){await section.requestFullscreen();return;}}catch{}
        section.classList.toggle('s04-expanded');expand.textContent=section.classList.contains('s04-expanded')?'ย่อหน้าจอ':'ขยายเต็มจอ';
      });
      section.addEventListener('fullscreenchange',()=>{expand.textContent=doc.fullscreenElement===section?'ย่อหน้าจอ':'ขยายเต็มจอ';});
      logoff=button('ตัดการเชื่อมต่อหน้า 09',disconnect);reload=button('อ่านข้อมูลล่าสุด',refresh,'s04-primary');
      toolbar.append(status,direct,logoff,expand);
      const shell=el('div','s04-shell'),mast=el('header','s04-mast'),intro=el('div');
      intro.append(el('small','','ฝ่ายขาย / ภาพรวมรายเดือน'),el('h2','','ติดตามยอดขายให้เห็นของที่จะส่ง'));
      month=el('strong','s04-month');mast.append(intro,month,reload);
      formBox=el('details','s04-auth');formBox.open=true;
      formBox.append(el('summary','','เชื่อมหน้า 09 · ดูยอดขายและรายการประชุม'));
      const form=el('form'),email=el('input'),password=el('input'),submit=el('button','s04-primary','เชื่อมหน้า 09');
      form.setAttribute('aria-label','เชื่อมบัญชีหน้า 09');
      email.type='email';email.required=true;email.autocomplete='username';email.placeholder='อีเมลฝ่ายขาย';email.setAttribute('aria-label',email.placeholder);
      password.type='password';password.required=true;password.autocomplete='current-password';password.placeholder='รหัสผ่านฝ่ายขาย';password.setAttribute('aria-label',password.placeholder);
      submit.type='submit';
      form.addEventListener('submit',async e=>{
        e.preventDefault();if(submit.disabled)return;submit.disabled=true;
        const pass=password.value;password.value='';
        try{await connect(email.value.trim(),pass);}finally{submit.disabled=false;}
      });
      form.append(email,password,submit);formBox.append(form);
      overview=el('section','s04-overview');overview.setAttribute('aria-label','ภาพรวมยอดขาย');
      shortage=el('details','s04-shortage');tools=el('section','s04-tools');
      const filters=el('div','s04-filters');filters.append(el('h2','','รายการขาย แยกหมวด'));
      finder=el('input');finder.type='search';finder.placeholder='ค้นหา PI / INV / ลูกค้า / สินค้า';finder.setAttribute('aria-label',finder.placeholder);
      finder.addEventListener('input',()=>paint(true));
      thickness=el('select');thickness.setAttribute('aria-label','ความหนา');thickness.addEventListener('change',()=>paint(true));
      filters.append(finder,thickness,button('ล้างตัวกรอง',()=>reset('all')));
      count=el('small','s04-count');tabs=el('nav','s04-tabs');tabs.setAttribute('aria-label','หมวดรายการขาย');
      for(const [id,label] of Object.entries(categories)){
        const b=button(label,()=>{category=id;paint(true);});b.dataset.group=id;tabs.append(b);
      }
      scroll=el('div','s04-scroll');scroll.setAttribute('aria-label','รายการประชุมจากหน้า 09');
      tools.append(filters,tabs,count,scroll);
      shell.append(mast,formBox,overview,shortage,tools);section.append(toolbar,shell);slot.append(section);
    }
    function reset(id){category=id;finder.value='';thickness.value='all';paint(true);}
    function renderOverview(state){
      const b=meeting?.breakdown||{},s=meeting?.shortage,goal=meeting?.goal;
      const cards=[
        ['sold','ยอดขายยืนยัน',state.groups?.confirmed,'โหลดแล้ว + มีเรือแล้ว + เปิด PI แล้ว'],
        ['loaded','ในยอดยืนยัน: โหลดแล้ว',b.loaded,'ตัดสต๊อกแล้ว ไม่หักซ้ำ'],
        ['pending','ในยอดยืนยัน: ยังไม่โหลด',b.pending,'รวมมีเรือแล้วและเปิด PI แล้ว'],
        ['shortage','ต้องผลิตเพิ่มตามยอดยืนยัน',s,'เทียบ Physical · ไม่รวมเจรจา / Forecast']
      ];
      overview.replaceChildren();
      for(const [key,label,m,hint] of cards){
        const card=el('article','s04-metric');card.dataset.overviewCard=key;
        card.append(el('h3','',label),el('strong','s04-value',qty(m?.equivalent25)),el('small','','แผ่นเทียบ 2.5 รวม'));
        if(m)card.append(el('b','s04-pieces',amounts(m)));
        card.append(el('small','',hint));
        if(key==='sold'&&m)card.append(el('small','',qty(m.orders)+' ใบขาย · '+qty(m.customers)+' ลูกค้า · '+qty(m.originalItems)+' รายการเดิม'));
        if(key==='loaded'&&m){
          const target=goal?.equivalent25,gap=goal?.remaining;
          card.append(line('เป้าโหลดเดือนนี้',qty(target)),line(gap<0?'โหลดเกินเป้า':'ยังต้องโหลดให้ถึงเป้า',Number.isFinite(gap)?qty(Math.abs(gap)):'—'));
          if(target>0&&Number.isFinite(m.equivalent25))card.append(el('small','',qty(m.equivalent25*100/target)+'% ของเป้า'));
        }
        if(key==='pending'&&m)for(const id of ['waiting','confirmed']){
          const jump=button('',()=>go(id),'s04-jump');jump.append(line(categories[id],qty(b[id]?.equivalent25)),el('small','',amounts(b[id])));card.append(jump);
        }
        if(key==='shortage'&&meeting){
          card.append(el('small','s04-warning',s?'สต๊อก '+when(meeting.stockDate)+(s.complete?'':' · เฉพาะส่วนที่ตรวจได้'):'รอฐานสต๊อกที่ตรงกับรายการขาย'));
        }
        overview.append(card);
      }
      shortage.hidden=!s;shortage.replaceChildren();
      if(!s){shortage.open=false;return;}
      shortage.append(el('summary','','ดูส่วนขาดรายสเปก ('+s.rows.length+')'+(s.missing?' · รอตรวจ '+s.missing:'')));
      shortage.append(el('small','','แบบจำลองจากสต๊อก '+when(meeting.stockDate)+' · ตรวจยอดคลังก่อนสั่งผลิต'));
      for(const r of s.rows)shortage.append(line(spec(r)+' · '+size(r)+' · ETD '+when(r.etd),qty(r.quantity)+' '+unit(r)+' · เทียบ 2.5 '+qty(r.equivalent25)));
    }
    function renderCategory(id,rows,filtered){
      const box=el('section','s04-category'),heading=el('div','s04-heading'),titles=el('div'),figures=el('div','s04-figures');
      box.dataset.categoryId=id;
      const summary=!filtered&&meeting.breakdown?.[id];
      const countText=summary?qty(summary.orders)+' ใบขาย/แผน · '+qty(summary.customers)+' ลูกค้า · '+qty(summary.originalItems)+' รายการเดิม':qty(rows.length)+' แถวสินค้า';
      titles.append(el('h3','',categories[id]),el('small','',countText));
      const sum=(field,kind)=>rows.reduce((v,r)=>v===null||!['strip','sheet'].includes(r.unit)?null:kind&&r.unit!==kind?v:Number.isFinite(r[field])?v+r[field]:null,0);
      const display=summary||{sheets:sum('quantity','sheet'),strips:sum('quantity','strip'),equivalent25:sum('equivalent25')};
      figures.append(el('b','',amounts(display)),el('span','','เทียบ 2.5 รวม '+qty(display.equivalent25)));
      heading.append(titles,figures);box.append(heading);
      const cancelled=id==='cancelled',table=el('table','s04-grid'),head=el('thead'),tr=el('tr'),body=el('tbody');
      table.setAttribute('aria-label','ตาราง '+categories[id]);
      const columns=['PI / เซลส์ / ลูกค้า',cancelled?'สินค้า':'สินค้า / สถานะ','จำนวน',...(cancelled?[]:['สต๊อกก่อนตัด','คงเหลือพันยอด']),'แผ่นที่ขายเทียบ 2.5'];
      for(const label of columns){const th=el('th','',label);th.scope='col';tr.append(th);}
      head.append(tr);table.append(head,body);
      let prev=null;
      for(const r of rows){
        const same=!!prev&&r.group!=null&&prev.group===r.group;
        const row=el('tr',!same?'s04-order':prev.thicknessMm!==r.thicknessMm?'s04-thick':'');
        const customer=el('td'),product=el('td');
        if(!same){
          customer.append(el('b','',r.document||'ยังไม่เปิด PI'),el('small','s04-seller',r.salesperson||''));
          if(r.invoice&&r.invoice!==r.document)customer.append(el('b','s04-invoice',r.invoice));
          customer.append(el('span','s04-customer',r.customer||'—'));
        }else customer.setAttribute('aria-label',r.customer||'—');
        product.append(el('b','',spec(r)),el('small','s04-size',size(r)));
        if(r.mixed)product.append(el('small','s04-mix','MIX · สมมติ '+(r.grade==='AAA'?'85%':'15%')));
        if(!cancelled){
          const info=el('div','s04-info'),badge=el('span','s04-badge',r.goodsStatus||'รอสถานะ');
          badge.dataset.status=r.goodsStatus||'';info.append(badge);
          if(r.etd)info.append(el('span','','ETD '+when(r.etd)));product.append(info);
        }
        row.append(customer,product);
        const cell=(v,name)=>{const c=el('td',Number.isFinite(v)&&v<0?'s04-negative':'',qty(v));if(name)c.append(el('small','s04-unit',name));return c;};
        row.append(cell(r.quantity,unit(r)));
        if(!cancelled)row.append(id==='loaded'?el('td','s04-cut','ตัดสต๊อกแล้ว'):cell(r.stockBefore),cell(r.remaining));
        row.append(cell(r.equivalent25));body.append(row);prev=r;
      }
      box.append(table);return box;
    }
    function paint(resetScroll=false){
      const rows=meeting?.rows,position=resetScroll?0:scroll.scrollTop;
      tools.hidden=!Array.isArray(rows);scroll.replaceChildren();count.textContent='';
      const term=finder.value.trim().toLocaleLowerCase().replaceAll(',',''),mm=thickness.value||'all';
      const subset=(rows||[]).filter(r=>(mm==='all'||String(r.thicknessMm)===mm)&&(!term||matches(r,term)));
      let visible=0;
      for(const b of tabs.children){
        const id=b.dataset.group,part=id==='all'?subset:subset.filter(r=>r.category===id);
        b.textContent=categories[id]+' '+qty(part.length);
        b.setAttribute('aria-pressed',String(id===category));b.hidden=id==='unresolved'&&!part.length;
        if(id!=='all'&&part.length&&(category==='all'||category===id)){
          scroll.append(renderCategory(id,part,!!term||mm!=='all'));visible+=part.length;
        }
      }
      if(!rows)return;
      count.textContent='แสดง '+qty(visible)+' แถวสินค้า · จำนวนในปุ่มนับแถวหลังแยกเกรด';
      if(!visible)scroll.append(el('p','s04-empty',rows.length?'ไม่พบรายการในตัวกรองนี้':'ยังไม่มีรายการที่ยืนยันได้ในเดือนนี้'));
      scroll.scrollTop=position;
    }
    function update(state,next){
      mount();meeting=next||null;
      const connected=!!meeting||state.connected===true;
      if(!connected||lastMonth!==state.month){category='all';finder.value='';thickness.value='all';shortage.open=false;}
      lastMonth=state.month;
      const selected=thickness.value,values=[...new Set((meeting?.rows||[]).map(r=>r.thicknessMm).filter(Number.isFinite))].sort((a,b)=>a-b);
      if(meeting||!connected){
        thickness.replaceChildren();
        for(const value of ['all',...values]){const option=el('option','',value==='all'?'ทุกความหนา':qty(value)+' มม.');option.value=String(value);thickness.append(option);}
        thickness.value=values.some(v=>String(v)===selected)?selected:'all';
      }
      month.textContent=monthName(state.month);status.dataset.state=state.state;
      const time=state.capturedAt&&Number.isFinite(Date.parse(state.capturedAt))?new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(state.capturedAt)):'';
      const source=state.state==='live'?'ข้อมูลสดหน้า 09 · '+time:state.state==='partial'?'ข้อมูลบางส่วนจากหน้า 09 · '+time:'';
      status.textContent=['ฝ่ายขาย · ดูอย่างเดียว',source,state.reason].filter(Boolean).join(' · ');
      formBox.hidden=connected;logoff.hidden=reload.hidden=!connected;reload.disabled=!meeting;
      renderOverview(state);paint();
    }
    function go(id){
      if(!meeting||!Object.hasOwn(categories,id))return false;
      section.open=true;reset(id);tools.tabIndex=-1;tools.focus({preventScroll:true});tools.scrollIntoView({block:'start'});return true;
    }
    function clear(){meeting=null;category='all';if(section)section.remove();section=null;slot.hidden=true;}
    return {update,go,clear};
  }
  root.AAFSales04MeetingUI={create};
})(window);
