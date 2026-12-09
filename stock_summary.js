/* Saved-state stock report. Inline price editors delegate to the existing
   section 02 catalog; this module never writes stock/storage or source sales. */
(() => {
  'use strict';
  const root=document.getElementById('stock-summary');
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number=(v,d=2)=>Number(v).toLocaleString('th-TH',{maximumFractionDigits:d});
  const when=v=>v&&!Number.isNaN(new Date(v).getTime())?new Date(v).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}):'ไม่ระบุเวลา';
  const reportDay=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?new Date(v+'T00:00:00+07:00').toLocaleDateString('th-TH',{timeZone:'Asia/Bangkok',day:'numeric',month:'long',year:'numeric'}):'ยังไม่มีรายงาน';
  const thicknessLabel=v=>Number(v).toFixed(1);
  const gradeOrder=['AV','AAA','A','B','F','REJ','C','UN','CTS'];
  const agingKeys=['d90','d180','d270','d360','dOver'];
  const agingLabels=['0–90 วัน','91–180 วัน','181–270 วัน','271–360 วัน','เกิน 360 วัน'];
  const standardArea=1220*2440;
  const blankUnit=()=>({qty:0,committedQty:0,reservedInStockQty:0,reservedProductionQty:0,freeQty:0,agingBaseQty:0,aging90:0,aging180:0,agingOver180:0,d90:0,d180:0,d270:0,d360:0,dOver:0,count:0});
  const blank=()=>({qty:0,baseQty:0,freeQty:0,committedQty:0,reservedInStockQty:0,reservedProductionQty:0,stripEq4x8:0,stripEq:0,eq4x8:0,eq:0,value:0,freeValue:0,freeEq4x8:0,freeEq:0,reservedEq4x8:0,reservedEq:0,reservedValue:0,reservedUnpricedQty:0,agingBaseQty:0,aging90:0,aging180:0,agingOver180:0,count:0,byUnit:{sheet:blankUnit(),strip:blankUnit()}});
  const add=(s,r)=>{for(const k of ['qty','baseQty','freeQty','committedQty','reservedInStockQty','reservedProductionQty','stripEq4x8','stripEq','eq4x8','eq','value','freeValue','freeEq4x8','freeEq','reservedEq4x8','reservedEq','reservedValue','reservedUnpricedQty','agingBaseQty','aging90','aging180','agingOver180'])s[k]+=r[k];s.count++;const unit=s.byUnit[r.unit];if(unit){for(const k of Object.keys(unit).filter(k=>k!=='count'))unit[k]+=r[k];unit.count++;}return s;};
  let latest=null,exporting=false,canvasLoader=null,headerExchangeRate=null,savedStockCatalog=null;
  let orderHeader=null,orderHeaderError='กำลังรอชุดรายงานเดือนที่ตรวจครบ',currentSalesGroups=null,liveSalesCards;
  const expandedCards=new Set();
  const expandedPhysicalGrades=new Set();
  const physicalGradeKey=node=>JSON.stringify([node.closest('[data-physical-group]')?.dataset.physicalGroup,node.dataset.physicalGrade]);
  function restorePhysicalGrades(container,opened=expandedPhysicalGrades){
    container?.querySelectorAll('details.ss-physical-grade-detail').forEach(node=>{node.open=opened.has(physicalGradeKey(node));});
  }
  // One live editor surface belongs to the registry controller. Move its DOM
  // through summary refreshes; never fork the note/followup draft or lose caret.
  function retainFreeSurface(){
    const panel=root?.querySelector('[data-free-followup-panel]');
    const active=document.activeElement,focused=panel?.contains(active)?active:null;
    const selection=focused&&typeof focused.selectionStart==='number'?{start:focused.selectionStart,end:focused.selectionEnd,direction:focused.selectionDirection}:null;
    panel?.remove();return {panel,focused,selection};
  }
  function restoreFreeSurface(retained={}){
    const fresh=root?.querySelector('[data-free-followup-panel]');
    if(fresh&&retained.panel)fresh.replaceWith(retained.panel);
    window.AAFOrderReview?.attachFreeSurface?.(root?.querySelector('[data-free-followup-host]'));
    if(retained.focused?.isConnected){retained.focused.focus({preventScroll:true});if(retained.selection)retained.focused.setSelectionRange(retained.selection.start,retained.selection.end,retained.selection.direction);}
  }
  // Price drafts remain a separate exact-spec catalog workflow. Reuse the
  // same node during report repaint; never discard edits or unlock annotations.
  function retainPriceSurface(){
    const panel=window.AAFStockDeclutter?.getPriceHost(root)||root?.querySelector('[data-stock-price-panel-host]'),active=document.activeElement;
    const focused=panel?.contains(active)?active:null;
    panel?.remove();return {panel,focused};
  }
  function restorePriceSurface(retained={}){
    const fresh=root?.querySelector('[data-stock-price-panel-host]');
    if(fresh&&retained.panel)fresh.replaceWith(retained.panel);
    const panel=root?.querySelector('[data-stock-price-panel-host]');
    if(panel?.id==='stock-mail-prices'){panel.hidden=false;panel.inert=false;}
    window.AAFStockPricePanel?.mount?.(panel,{service:window.AAFStockPriceEditor,context:latest,onSaved:()=>{
      if(window.AAFOrderReview?.isDirty?.()||window.AAFOrderReview?.isSaving?.()||window.AAFSalesPreview?.isDirty?.()||window.AAFSalesPreview?.isSaving?.())return false;
      // Use the existing guarded read-only refresh; it does not import mail,
      // repeat reservations or reload away unrelated unsaved form state.
      const refresh=document.getElementById('stock-owner-reload')||document.getElementById('stock-sales-reload')||document.getElementById('stock-report-retry')||document.getElementById('reload-shared');
      if(!refresh)return false;refresh.click();return true;
    }});
    if(retained.focused?.isConnected)retained.focused.focus({preventScroll:true});
    window.AAFStockDeclutter?.restore(root);
  }
  const expandedThickness=new Set();
  const expandedSizeGrades=new Set();
  const expandedThicknessProduction=new Set();
  // Scenario inputs are browser-memory estimates, never saved catalog prices.
  const productionSettings={woodPricePerTonne:'1550',dailyCapacitySheets:'17500',fuelPricePerTonne:'1050',fuelTonnesPerDay:'80'};
  const productionSettingLabels={woodPricePerTonne:['ราคาไม้ยูคา','บาท / ตัน'],dailyCapacitySheets:['กำลังผลิตเฉลี่ย','แผ่นเทียบ 4×8 หนา 2.5 มม. / วัน'],fuelPricePerTonne:['ราคาเชื้อเพลิง','บาท / ตัน'],fuelTonnesPerDay:['ใช้เชื้อเพลิง','ตัน / วัน']};

  // Saved stock prices are independent of the sales-allocation package. Exact
  // identity is required; never apply yesterday's prices/quantities as today's
  // complete sales report, or turn an unknown unit price into zero.
  function withSavedCatalog(m,catalog,fx){
    const empty=()=>({...m,savedCatalog:null,rows:m.rows.map(r=>({...r,catalogPrice:null,catalogCurrency:null,catalogValue:null,catalogFreeValue:null}))});
    if(!catalog||String(catalog.revision)!==String(m.revision)||catalog.reportDate!==m.reportDate||!Array.isArray(catalog.rows)||catalog.rows.length!==m.rows.length)return empty();
    const rows=new Map(catalog.rows.map(r=>[String(r.key),r]));
    const fields=['w','l','t','grade','unit','qty','committedQty','freeQty'];
    if(rows.size!==m.rows.length||m.rows.some(r=>{const c=rows.get(String(r.key));return !c||fields.some(k=>['grade','unit'].includes(k)?c[k]!==r[k]:Number(c[k])!==Number(r[k]));}))return empty();
    const rate=validHeaderFx(fx)?.rate??null;
    const totals={sheet:{known:0,unknown:0,pricedRows:0},strip:{known:0,unknown:0,pricedRows:0}};
    const decorated=m.rows.map(r=>{
      const c=rows.get(String(r.key)),price=typeof c.price==='number'&&Number.isFinite(c.price)&&c.price>0?c.price:null;
      const currency=['THB','USD'].includes(c.currency)?c.currency:null;
      const factor=currency==='THB'?1:currency==='USD'?rate:null;
      const value=price!==null&&factor!==null?r.qty*price*factor:null,free=price!==null&&factor!==null?r.freeQty*price*factor:null;
      const safeValue=value!==null&&Number.isFinite(value)?value:null,safeFree=free!==null&&Number.isFinite(free)?free:null;
      const total=totals[r.unit];
      if(total){if(safeValue!==null){total.known+=safeValue;if(r.qty>0)total.pricedRows++;}else total.unknown+=r.qty;}
      return {...r,catalogPrice:price,catalogCurrency:currency,catalogValue:safeValue,catalogFreeValue:safeFree};
    });
    if(Object.values(totals).some(t=>!Number.isFinite(t.known)||!Number.isFinite(t.unknown)))return empty();
    return {...m,rows:decorated,savedCatalog:{catalogRevision:catalog.catalogRevision,savedAt:catalog.savedAt||'',totals}};
  }
  function stockPriceCells(r){
    const applied=Object.hasOwn(r,'catalogPrice'),price=applied?r.catalogPrice:(r.priceMissing||!(r.price>0)?null:r.price),currency=applied?r.catalogCurrency:r.curr;
    const value=applied?r.catalogValue:price===null?null:r.value,free=applied?r.catalogFreeValue:price===null?null:r.freeValue;
    const monetary=v=>v===null?'—':number(v);
    return `<td class="ss-num" data-saved-price>${price===null?'—':number(price,4)}<small>${esc(currency||'ยังไม่ทราบราคา/สกุลเงิน')}</small></td><td class="ss-num" data-saved-value>${monetary(value)}</td><td class="ss-num" data-saved-free-value>${monetary(free)}</td>`;
  }
  function savedPhysicalValueHTML(m){
    const c=m?.savedCatalog;if(!c)return '<b>—</b><small>รอยืนยันชุดราคาสต๊อก · ไม่ใช้ราคาขายหรือศูนย์แทน</small>';
    const values=['sheet','strip'].map(unit=>{
      const t=c.totals[unit],label=unit==='sheet'?'แผ่น':'ไม้แถบ';
      return `<div>${label}: <b>${t.pricedRows||!t.unknown?'฿ '+number(t.known):'—'}</b>${t.unknown?` <small>เฉพาะส่วนที่มีราคา · รอราคา/FX ${number(t.unknown)} ${unit==='sheet'?'แผ่น':'ชิ้น'}</small>`:''}</div>`;
    }).join('');
    return `${values}<small>Physical × ราคาประเมินที่บันทึก · ไม่ขึ้นกับยอดจองหรือรับเงิน · ไม่ใช่ราคาขายจริง</small><small>ชุดราคา ${esc(c.catalogRevision??'—')}${c.savedAt?' · เซฟ '+esc(when(c.savedAt)):''} · ยังไม่เปิดอัปเดตเฉลี่ย 6 เดือนอัตโนมัติ</small>`;
  }
  function repaintSavedCatalog(){
    if(!latest)return;latest=withSavedCatalog(latest,savedStockCatalog,headerExchangeRate);
    for(const node of root?.querySelectorAll('.ss-stock-row[data-stock-row-key]')||[]){
      const r=latest.rows.find(row=>String(row.key)===node.dataset.stockRowKey);if(!r)continue;
      const container=document.createElement('tr');container.innerHTML=stockPriceCells(r);
      for(const name of ['data-saved-price','data-saved-value','data-saved-free-value']){const old=node.querySelector('['+name+']'),fresh=container.querySelector('['+name+']');if(old&&fresh)old.replaceWith(fresh);}
    }
    const value=root?.querySelector('[data-basic-stock="physical"] .ss-kpi-value');if(value)value.innerHTML='<span>มูลค่าสต๊อกจริง · ราคาที่บันทึก</span>'+savedPhysicalValueHTML(latest);
    const overview=root?.querySelector('[data-basic-stock="physical"] .ss-card-overview-wrap');
    if(overview)overview.innerHTML=renderCardOverview('physical','สต๊อกจริง · Physical','',{
      byUnit:{sheet:latest.total.byUnit.sheet.qty,strip:latest.total.byUnit.strip.qty}
    },null,latest);
    // The monthly sales header must also follow asynchronously verified current
    // catalog/FX values. Only repaint cards, never rebuild notes or draft editors.
    if(window.AAFOrderHeader)setSalesSummary(latest.salesSummary||null);
    restorePriceSurface();
  }
  function setSavedStockCatalog(value){savedStockCatalog=value;repaintSavedCatalog();}

  // A dated FX reference is independently readable even when sales/valuation
  // readiness is pending. It must never turn pending money totals into estimates.
  function validHeaderFx(value){
    if(!value||value.basis!=='BOT_USD_THB_BUYING_TRANSFER'||typeof value.rate!=='number'||!Number.isFinite(value.rate)||value.rate<=0||value.rate>1000||!['current','stale','unavailable'].includes(value.status))return null;
    const date=value.date;if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return null;
    const parsed=new Date(date+'T00:00:00Z');if(Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)return null;
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
    if(date>[parts.year,parts.month,parts.day].join('-'))return null;
    return {rate:value.rate,date,status:value.status,basis:value.basis};
  }
  function exchangeRateDisplay(summary,reference){
    const catalog=summary?.catalog;
    if(typeof catalog?.fxThbPerUsd==='number'&&Number.isFinite(catalog.fxThbPerUsd)&&catalog.fxThbPerUsd>0&&catalog.fxThbPerUsd<=1000)return {rate:catalog.fxThbPerUsd,status:catalog.fxStatus||'เรทที่บันทึกไว้ในหัวข้อ 02 · ไม่ใช่เรทรับเงินจริง'};
    const fx=validHeaderFx(reference);
    if(!fx)return {rate:null,status:'ยังยืนยันเรท USD ไม่ได้ · ไม่ใช้ 0 แทน'};
    const prefix=fx.status==='current'?'ธปท. ซื้อเงินโอน':fx.status==='stale'?'ธปท. ซื้อเงินโอน · ข้อมูลเกิน 7 วัน':'ดึงเรทล่าสุดไม่สำเร็จ · คงเรท ธปท. ที่ยืนยันแล้ว';
    return {rate:fx.rate,status:prefix+' · '+reportDay(fx.date)+' · บาท / 1 USD · อัตรารายวัน ไม่ใช่เรทรับเงินจริง'};
  }
  function paintExchangeRate(){
    const display=exchangeRateDisplay(window.AAFOrderHeader?null:latest?.salesSummary,headerExchangeRate);
    const value=root?.querySelector('.ss-exchange b');if(value)value.textContent=display.rate===null?'—':number(display.rate,4);
    const status=root?.querySelector('.ss-exchange small');if(status)status.textContent=display.status;
    const dailySource=root?.querySelector('.ss-overview-source');if(dailySource)dailySource.textContent=overviewSourceText(latest);
  }
  function setExchangeRate(value){
    headerExchangeRate=validHeaderFx(value);
    if(latest)latest={...latest,headerExchangeRate};
    paintExchangeRate();
    repaintSavedCatalog();
  }

  function model(data,calculate){
    if(!data.report||!Array.isArray(data.rows)||!data.rows.length)throw new Error('ยังไม่มีรายงานสต๊อกส่วนกลาง');
    const keys=new Set();
    const rows=data.rows.map(r=>{
      if(typeof r.key!=='string'||!r.key.trim()||keys.has(r.key)||!['sheet','strip'].includes(r.unit))throw new Error('รหัสสเปกซ้ำหรือหน่วยสต๊อกไม่ครบ');
      keys.add(r.key);
      const result={};
      result.rawSource=r.rawSource!==false;
      result.retained=!!r.retained;
      result.priceMissing=!!r.priceMissing;
      // Whitelist display fields: no account, token or permissions enter the report.
      for(const k of ['key','sku','desc','size','w','l','t','grade','unit','followup','note','followupBy','followupAt','noteBy','noteAt'])result[k]=r[k]??'';
      for(const k of ['qty','baseQty','freeQty','committedQty',...agingKeys]){
        if(r.rawSource===false&&agingKeys.includes(k)){result[k]=0;continue;}
        if(typeof r[k]!=='number'||!Number.isFinite(r[k])||r[k]<0)throw new Error('ข้อมูลจำนวนไม่ครบ: '+(r.key||r.sku)+' / '+k);
        result[k]=r[k];
      }
      if(!r.grade||['w','l','t'].some(k=>!Number.isFinite(Number(r[k]))||Number(r[k])<=0))throw new Error('ขนาดหรือเกรดไม่ครบ');
      // Split each saved spec before aggregating: spare stock in another spec
      // cannot cover this spec's shortage. Saved/manual Free remains untouched.
      result.reservedInStockQty=Math.min(r.qty,r.committedQty);
      result.reservedProductionQty=Math.max(0,r.committedQty-r.qty);
      result.freeReconciliationException=Math.abs(r.qty-result.reservedInStockQty-r.freeQty)>0.000001;
      // Display-only equivalents. Never add strip pieces to real sheet counts,
      // or feed these equivalents back into stock allocation / source Aging.
      result.stripEq4x8=r.unit==='strip'?r.qty*Number(r.w)*Number(r.l)/standardArea:0;
      result.stripEq=result.stripEq4x8*Number(r.t)/2.5;
      if(!Number.isFinite(result.stripEq4x8)||!Number.isFinite(result.stripEq))throw new Error('ข้อมูลเทียบไม้แถบไม่ถูกต้อง');
      // Area equivalent at the row's original thickness, using saved Physical only.
      result.eq4x8=r.unit==='strip'?0:r.qty*(Number(r.w)*Number(r.l)/standardArea);
      if(!Number.isFinite(result.eq4x8))throw new Error('ข้อมูลแปลง 4×8 ไม่ถูกต้อง');
      const v=calculate(r);
      for(const k of ['eq','value','freeValue','price']){if(!Number.isFinite(v[k])||v[k]<0)throw new Error('ข้อมูลมูลค่าไม่ครบ');result[k]=v[k];}
      if(r.unit==='strip')result.eq=0;
      result.curr=v.curr;result.physicalAt=r.physicalOverride?.at||'';result.freeAt=r.freeOverride?.at||'';
      result.manualFreeOverride=!!r.freeOverride;
      const area=r.unit==='strip'?0:Number(r.w)*Number(r.l)/standardArea,thickness=Number(r.t)/2.5;
      result.freeEq4x8=r.freeQty*area;result.freeEq=result.freeEq4x8*thickness;
      result.reservedEq4x8=r.committedQty*area;result.reservedEq=result.reservedEq4x8*thickness;
      result.reservedValue=r.committedQty*v.price*(v.curr==='USD'?data.exchangeRate:1);
      result.reservedUnpricedQty=r.priceMissing||!(v.price>0)?r.committedQty:0;
      result.agingBaseQty=result.rawSource?r.baseQty:0;
      result.aging90=result.d90;result.aging180=result.d180;result.agingOver180=result.d270+result.d360+result.dOver;
      for(const k of ['freeEq4x8','freeEq','reservedEq4x8','reservedEq','reservedValue'])if(!Number.isFinite(result[k])||result[k]<0)throw new Error('ข้อมูลยอดเทียบไม่ถูกต้อง');
      return result;
    }).sort((a,b)=>Number(a.t)-Number(b.t)||Number(a.w)-Number(b.w)||Number(a.l)-Number(b.l)||String(a.grade).localeCompare(String(b.grade))||String(a.key).localeCompare(String(b.key)));
    const total=blank(),grades=new Map(gradeOrder.map(g=>[g,blank()])),thickness=new Map(),thicknessGrades=new Map(),aging=agingKeys.map(()=>0),agingEquivalent=agingKeys.map(()=>0),agingEquivalentByThickness=new Map();
    for(const r of rows){
      add(total,r);if(!grades.has(r.grade))grades.set(r.grade,blank());add(grades.get(r.grade),r);const t=String(Number(r.t));if(!thickness.has(t))thickness.set(t,blank());add(thickness.get(t),r);
      // Detail only: include every grade actually retained in this thickness,
      // even at zero. Reuse per-spec subsets and unit buckets, never a second
      // allocation or an aggregate Physical-minus-demand calculation.
      if(!thicknessGrades.has(t))thicknessGrades.set(t,new Map());
      const children=thicknessGrades.get(t);if(!children.has(r.grade))children.set(r.grade,blank());add(children.get(r.grade),r);
      agingKeys.forEach((k,i)=>aging[i]+=r[k]);
      if(r.rawSource&&r.unit!=='strip'){
        if(!agingEquivalentByThickness.has(t))agingEquivalentByThickness.set(t,agingKeys.map(()=>0));
        const ta=agingEquivalentByThickness.get(t),areaFactor=Number(r.w)*Number(r.l)/standardArea;
        agingKeys.forEach((k,i)=>{const equivalent=r[k]*areaFactor;agingEquivalent[i]+=equivalent;ta[i]+=equivalent;});
      }
    }
    let cash=null,cashError='';
    try{cash=window.AAFStockCash?.build(data)||null;}catch(e){cashError=e.message;}
    let sold=null;
    const evidence=data.soldSummary;
    if(evidence?.status==='verified'&&evidence.month===data.report.reportDate?.slice(0,7)&&Number.isFinite(Date.parse(evidence.capturedAt))){
      const sheet=evidence.totals?.sheet,strip=evidence.totals?.strip;
      const valid=b=>b&&['qty','eq4x8','eq','valueTHB','valueUSD','unpricedQty'].every(k=>typeof b[k]==='number'&&Number.isFinite(b[k])&&b[k]>=0);
      if(valid(sheet)&&valid(strip)&&Number.isFinite(data.exchangeRate)&&data.exchangeRate>0)sold={qty:sheet.qty,stripQty:strip.qty,eq4x8:sheet.eq4x8+strip.eq4x8,eq:sheet.eq+strip.eq,value:sheet.valueTHB+strip.valueTHB+(sheet.valueUSD+strip.valueUSD)*data.exchangeRate,unpricedQty:sheet.unpricedQty+strip.unpricedQty,month:String(evidence.month),capturedAt:String(evidence.capturedAt)};
    }
    const currentMonthSold=window.AAFOrderHeader?.currentMonthSoldView(data.currentMonthSold)||null;
    const reservationPlan={checksum:typeof data.sellablePlan?.checksum==='string'?data.sellablePlan.checksum:null,capturedAt:typeof data.sellablePlan?.source?.capturedAt==='string'?data.sellablePlan.source.capturedAt:null,
      reportDate:typeof data.sellablePlan?.reportDate==='string'?data.sellablePlan.reportDate:null,appliedAt:typeof data.sellablePlan?.appliedAt==='string'?data.sellablePlan.appliedAt:null};
    const gradeRank=g=>gradeOrder.includes(g)?gradeOrder.indexOf(g):gradeOrder.length;
    const orderedThicknessGrades=[...thicknessGrades].map(([t,children])=>[t,[...children].sort(([a],[b])=>gradeRank(a)-gradeRank(b)||(a<b?-1:a>b?1:0))]);
    const m={rows,total,grades:[...grades],thickness:[...thickness],thicknessGrades:orderedThicknessGrades,aging,agingEquivalent,agingEquivalentByThickness:[...agingEquivalentByThickness],reportDate:data.report.reportDate,updatedAt:data.updatedAt,importedAt:data.importedAt,revision:String(data.revision??''),exchangeRate:data.exchangeRate,sourceRowCount:data.report.sourceRowCount,renderedAt:new Date().toISOString(),cash,cashError,sold,currentMonthSold,reservationPlan};
    m.currentAllocation=window.AAFOrderHeader?.currentAllocationView(data.currentAllocation,currentWarehouse(m),currentMonthSold)||null;
    m.productionLoading=data.currentAllocation?.productionLoading||null;
    m.snapshotChecksum=data.report.checksum??null;
    // Source quantities are the signed Aging base, not sellable or manually
    // adjusted Physical. Give the projector the unsorted response and native ordinals.
    m.mailPriceSource=window.AAFStockMailPriceRows?.build(data)??{status:'unavailable',rows:[],reason:'ยังโหลดรายการจากเมล Aging ไม่ครบ'};
    m.savedProductionCustomers=data.savedProductionCustomers??null;
    // Separate immutable display projection. Raw Aging above remains on the
    // mail's original specifications; follow only the server's saved move graph.
    m.postTransferAging=window.AAFStockAgingProjection?.build(data)||{status:'pending',reason:'ยังโหลดตัวตรวจ Aging หลังโยกไม่ครบ'};
    return m;
  }
  const cell=n=>'<td class="ss-num">'+number(n)+'</td>';
  const stockQuantityText=(totals,field)=>totals.byUnit?.strip.count?number(totals.byUnit.sheet[field])+' แผ่น · ไม้แถบ '+number(totals.byUnit.strip[field])+' ชิ้น':number(totals[field])+' แผ่น';
  const stockQuantityCell=(totals,field,free=false,extra='')=>'<td class="ss-num'+(free?' ss-free':'')+(extra?' '+extra:'')+'">'+(totals.byUnit?.strip.count?number(totals.byUnit.sheet[field])+' แผ่น<small style="display:block">ไม้แถบ '+number(totals.byUnit.strip[field])+' ชิ้น</small>':number(totals[field]))+'</td>';
  const stripEquivalent=(v,field)=>v.byUnit?.strip.count?`<small class="ss-strip-equivalent">ไม้แถบเทียบ ${number(v[field],2)} แผ่น</small>`:'';
  const equivalents=v=>`<td class="ss-num ss-equivalent">${number(v.eq4x8,2)}${stripEquivalent(v,'stripEq4x8')}</td><td class="ss-num ss-equivalent">${number(v.eq,2)}${stripEquivalent(v,'stripEq')}</td>`;
  function physicalEquivalentsHTML(m){
    if(!m?.total)return '';
    const v=m.total;
    return `<dl class="ss-physical-equivalents ss-physical-with-strips">${[['เทียบ 4×8 · ความหนาเดิม','eq4x8','stripEq4x8'],['เทียบ 4×8 · หนา 2.5 มม.','eq','stripEq']].map(([label,sheet,strip])=>`<div><dt>${label} · เฉพาะแผ่น</dt><dd>${number(v[sheet],2)} <small>แผ่น</small>${stripEquivalent(v,strip)}<span class="ss-combined-equivalent">รวมไม้แถบแล้ว <b>${number(v[sheet]+v[strip],2)}</b> แผ่นเทียบ</span></dd></div>`).join('')}</dl>`;
  }
  // Read-only saved-plan detail. Never run another allocation or net a shortage
  // against spare stock in a different exact specification or unit.
  function thicknessProduction(m,key){
    const pending=reason=>({status:'pending',reason,grades:[],byUnit:null});
    // Saved allocation quantities use hundredths. Do not silently render a
    // finer positive quantity as zero or round it into a production order.
    const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&Number.isSafeInteger(Math.round(v*100))&&Math.abs(v*100-Math.round(v*100))<0.000001&&(v===0||Math.round(v*100)>0);
    const same=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<0.000001;
    if(!m||!Array.isArray(m.rows)||!/^\d{4}-\d{2}-\d{2}$/.test(m.reportDate||'')||!Number.isFinite(Date.parse(m.reportDate+'T00:00:00Z'))||new Date(m.reportDate+'T00:00:00Z').toISOString().slice(0,10)!==m.reportDate||!/^\d+$/.test(m.revision||''))return pending('ยังไม่ยืนยันวันที่รายงานหรือรุ่นข้อมูลที่บันทึก');
    const keys=new Set();
    for(const row of m.rows){if(!row||typeof row.key!=='string'||!row.key||keys.has(row.key))return pending('พบรหัสสเปกซ้ำหรือไม่ครบ · ไม่รวมยอดซ้ำ');keys.add(row.key);}
    const rows=m.rows.filter(r=>String(Number(r.t))===key),parent=m.thickness?.find(([t])=>t===key)?.[1],expected=m.thicknessGrades?.find(([t])=>t===key)?.[1];
    if(!rows.length||!parent||!Array.isArray(expected))return pending('ยังไม่มีรายละเอียดสเปกที่ตรวจครบสำหรับความหนานี้');
    if(expected.some(entry=>!Array.isArray(entry)||entry.length!==2||typeof entry[0]!=='string'||!entry[1])||new Set(expected.map(([grade])=>grade)).size!==expected.length)return pending('ชุดยอดสรุปเกรดซ้ำหรือไม่ครบ · รอตรวจ');
    const grouped=new Map(),byUnit={sheet:0,strip:0};
    for(const r of rows){
      if(!['sheet','strip'].includes(r.unit)||typeof r.grade!=='string'||!r.grade.trim()||!['w','l','t'].every(k=>Number.isFinite(Number(r[k]))&&Number(r[k])>0)||!['qty','committedQty','reservedInStockQty','reservedProductionQty'].every(k=>finite(r[k]))||!same(r.reservedInStockQty,Math.min(r.qty,r.committedQty))||!same(r.reservedInStockQty+r.reservedProductionQty,r.committedQty))return pending('จำนวน ขนาด เกรด หรือหน่วยไม่ครบ/ไม่ตรงกัน หรือจำนวนละเอียดเกินสองตำแหน่ง · ไม่ปัดยอดหรือใช้ศูนย์แทน');
      if(!grouped.has(r.grade))grouped.set(r.grade,{grade:r.grade,byUnit:{sheet:0,strip:0},specs:[]});
      const group=grouped.get(r.grade);group.byUnit[r.unit]+=r.reservedProductionQty;byUnit[r.unit]+=r.reservedProductionQty;
      if(r.reservedProductionQty>0)group.specs.push({key:r.key,w:Number(r.w),l:Number(r.l),unit:r.unit,qty:r.reservedProductionQty});
    }
    if(expected.length!==grouped.size||expected.some(([grade,v])=>!grouped.has(grade)||['sheet','strip'].some(unit=>!same(grouped.get(grade).byUnit[unit],v.byUnit?.[unit]?.reservedProductionQty)))||['sheet','strip'].some(unit=>!same(byUnit[unit],parent.byUnit?.[unit]?.reservedProductionQty)))return pending('ยอดรายขนาดไม่ตรงกับยอดเกรด/ความหนาที่บันทึก · รอตรวจ ไม่แสดงยอดประมาณ');
    return {status:'saved-plan',grades:expected.map(([grade])=>grouped.get(grade)).filter(g=>g.specs.length),byUnit,fractional:rows.some(r=>!Number.isInteger(r.reservedProductionQty))};
  }
  const productionQuantity=totals=>['sheet','strip'].filter(unit=>totals[unit]>0).map(unit=>number(totals[unit])+' '+(unit==='sheet'?'แผ่น':'ชิ้นไม้แถบ')).join(' · ');
  // Whole saved warehouse plan, independent of every screen/month filter.
  // Validate existing per-spec subsets; do not allocate or reserve again.
  function allProduction(m){
    const pending=reason=>({status:'pending',reason,byUnit:null,rows:[],thickness:[]});
    if(!Array.isArray(m?.rows)||!m.rows.length||!Array.isArray(m.thickness)||!Array.isArray(m.thicknessGrades))return pending('ยังไม่มีฐานสต๊อกและแผนที่บันทึกครบชุด');
    const keys=[...new Set(m.rows.map(r=>String(Number(r?.t))))];
    const complete=entries=>entries.length===keys.length&&entries.every(e=>Array.isArray(e)&&e.length===2&&keys.includes(e[0]))&&new Set(entries.map(e=>e[0])).size===keys.length;
    if(!complete(m.thickness)||!complete(m.thicknessGrades))return pending('รายการความหนาไม่ครบหรือซ้ำ · ยังไม่รวมยอดทั้งคลัง');
    const byUnit={sheet:0,strip:0},thickness=[];
    for(const key of keys.sort((a,b)=>Number(a)-Number(b))){
      const part=thicknessProduction(m,key);
      if(part.status!=='saved-plan')return pending(part.reason);
      for(const unit of ['sheet','strip'])byUnit[unit]+=Math.round(part.byUnit[unit]*100);
      if(part.grades.length)thickness.push({t:Number(key),byUnit:{...part.byUnit}});
    }
    for(const unit of ['sheet','strip']){
      const total=m.total?.byUnit?.[unit]?.reservedProductionQty;
      if(!Number.isSafeInteger(byUnit[unit])||typeof total!=='number'||!Number.isFinite(total)||total<0||Math.abs(byUnit[unit]/100-total)>0.000001)return pending('ยอดรายสเปกไม่ตรงกับยอดต้องผลิตทั้งคลัง · รอตรวจ');
      byUnit[unit]/=100;
    }
    const rank=g=>gradeOrder.includes(g)?gradeOrder.indexOf(g):gradeOrder.length;
    const rows=m.rows.filter(r=>r.reservedProductionQty>0).map(r=>({key:r.key,w:Number(r.w),l:Number(r.l),t:Number(r.t),grade:r.grade,unit:r.unit,demand:r.committedQty,allocated:r.reservedInStockQty,shortage:r.reservedProductionQty})).sort((a,b)=>a.t-b.t||rank(a.grade)-rank(b.grade)||a.grade.localeCompare(b.grade)||a.w-b.w||a.l-b.l||a.unit.localeCompare(b.unit)||a.key.localeCompare(b.key));
    return {status:'saved-plan',byUnit,rows,thickness,fractional:rows.some(r=>!Number.isInteger(r.shortage))};
  }
  function productionOrderDetails(group){
    const pending=()=>({status:'pending',rows:[]});
    if(!Array.isArray(group.orders))return pending();
    const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-6;
    const parse=raw=>{
      const text=raw.trim();if(!text||/^[-–—]+$/.test(text))return {status:'missing',date:null};
      const m=text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);if(!m)return {status:'invalid',date:null};
      let year=Number(m[3]);if(m[3].length===2)year=year<50?2000+year:2500+year-543;else if(year>=2400)year-=543;
      const day=Number(m[1]),month=Number(m[2]),date=new Date(Date.UTC(year,month-1,day));
      if(year<1900||year>2199||date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return {status:'invalid',date:null};
      return {status:'dated',date:date.toISOString().slice(0,10)};
    };
    const specs=new Map(group.specs.map(s=>[s.key,s])),sums=new Map(),dateSums=new Map(),seen=new Set(),rows=[];
    for(const order of group.orders){
      if(!order||!Number.isSafeInteger(order.sourceRow)||order.sourceRow<0||!Number.isSafeInteger(order.itemIndex)||order.itemIndex<0||!specs.has(order.specKey)||!Number.isFinite(order.shortage)||order.shortage<=0||!/^\d{4}-(0[1-9]|1[0-2])$/.test(order.sourceMonth)||!['customer','document','sourceStatus','goodsStatus','etdRaw'].every(k=>typeof order[k]==='string'&&order[k].length<=4000))return pending();
      const id=order.sourceRow+':'+order.itemIndex+':'+order.specKey,parsed=parse(order.etdRaw);
      if(seen.has(id)||parsed.status!==order.dateStatus||parsed.date!==order.date)return pending();seen.add(id);
      const sum=sums.get(order.specKey)||{shortage:0,dated:0,missing:0,invalid:0};sum.shortage+=order.shortage;sum[parsed.status]+=order.shortage;sums.set(order.specKey,sum);
      if(order.date)dateSums.set(order.date,(dateSums.get(order.date)||0)+order.shortage);
      const spec=specs.get(order.specKey);rows.push({...order,t:spec.t,grade:spec.grade,w:spec.w,l:spec.l,unit:spec.unit});
    }
    if(sums.size!==specs.size||group.dates.length!==dateSums.size)return pending();
    for(const [key,spec]of specs){const sum=sums.get(key);if(!sum||!close(sum.shortage,spec.shortage)||!close(sum.dated,spec.datedQuantity)||!close(sum.missing,spec.missingQuantity)||!close(sum.invalid,spec.invalidQuantity))return pending();}
    for(const date of group.dates)if(!close(date.quantity,dateSums.get(date.date)))return pending();
    rows.sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||a.sourceRow-b.sourceRow||a.itemIndex-b.itemIndex||a.specKey.localeCompare(b.specKey));
    return {status:'verified',rows};
  }
  function productionDeadlines(m,view=allProduction(m),raw=m?.productionLoading){
    const pending=reason=>({status:'pending',reason,byThickness:{}}),fail=()=>pending('รอยืนยันแผนโหลดหน้า 09 ที่ตรงกับแผนจองชุดนี้');
    const allocation=window.AAFOrderHeader?.currentAllocationView?.(m?.currentAllocation,currentWarehouse(m),m?.currentMonthSold);
    const close=(a,b)=>typeof a==='number'&&Number.isFinite(a)&&a>=0&&typeof b==='number'&&Number.isFinite(b)&&b>=0&&Math.abs(a-b)<1e-6;
    const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
    if(view.status!=='saved-plan'||allocation?.status!=='verified-allocation'||raw?.version!==1||raw.status!=='verified'||raw.dateBasis!=='ETD LOAD'||raw.source?.page!==9||raw.source.sourceIsLive!==false||raw.source.checksum!==allocation.source?.checksum||raw.source.capturedAt!==allocation.source?.capturedAt||!Array.isArray(raw.byThickness)||JSON.stringify(raw.excludedGrades)!=='["B","F"]')return fail();
    for(const k of ['revision','reportDate','planChecksum','planCapturedAt'])if(raw.stock?.[k]!==allocation.stock?.[k])return fail();
    const included=view.rows.filter(r=>!['B','F'].includes(r.grade.trim().toUpperCase())),expected=new Map(),seen=new Set(),byThickness={},dateGroups=[],sums={sheet:0,strip:0};
    for(const r of included){const edges=[r.w,r.l].sort((a,b)=>a-b),key=[r.t,r.grade,...edges,r.unit].join('|'),prior=expected.get(key);if(prior)prior.shortage+=r.shortage;else expected.set(key,{...r,key,w:edges[0],l:edges[1]});}
    for(const u of ['sheet','strip']){
      const includeTotal=included.filter(r=>r.unit===u).reduce((n,r)=>n+r.shortage,0);
      if(!close(raw.allShortage?.[u],view.byUnit[u])||!close(raw.totals?.[u],includeTotal)||!close(raw.excluded?.[u],view.byUnit[u]-includeTotal))return fail();
    }
    const groupKeys=new Set();
    for(const group of raw.byThickness){
      const key=String(group.thickness)+'|'+group.unit;
      if(!Number.isFinite(group.thickness)||group.thickness<=0||!['sheet','strip'].includes(group.unit)||groupKeys.has(key)||!Array.isArray(group.specs)||!Array.isArray(group.dates)||!Array.isArray(group.invalidDateValues))return fail();groupKeys.add(key);
      let qty=0,dated=0,missing=0,invalid=0;
      for(const s of group.specs){const r=expected.get(s.key);if(!r||seen.has(s.key)||['w','l','t','grade','unit'].some(k=>s[k]!==r[k])||r.t!==group.thickness||r.unit!==group.unit||!close(s.shortage,r.shortage)||!close(s.datedQuantity+s.missingQuantity+s.invalidQuantity,s.shortage)||!['datedQuantity','missingQuantity','invalidQuantity'].every(k=>close(s[k],s[k])))return fail();seen.add(s.key);qty+=s.shortage;dated+=s.datedQuantity;missing+=s.missingQuantity;invalid+=s.invalidQuantity;}
      if(!close(group.shortage,qty)||!close(group.datedQuantity,dated)||!close(group.missingQuantity,missing)||!close(group.invalidQuantity,invalid)||!close(group.overdueQuantity,group.overdueQuantity)||group.overdueQuantity>dated+1e-6)return fail();
      let dateQty=0;const dateKeys=new Set();for(const d of group.dates){if(!validDate(d.date)||dateKeys.has(d.date)||!close(d.quantity,d.quantity)||d.quantity<=0)return fail();dateKeys.add(d.date);dateQty+=d.quantity;}
      const first=[...dateKeys].sort()[0]||null;
      if(!close(dateQty,dated)||group.earliestDate!==first||group.finishBeforeDate!==first)return fail();
      sums[group.unit]+=qty;
      const detail={status:first?'dated':'pending',date:first,finishBeforeDate:first,datedQuantity:dated,missingQuantity:missing,invalidQuantity:invalid,dates:group.dates.map(d=>({date:d.date,quantity:d.quantity})),unit:group.unit,customerDetails:productionOrderDetails(group)};
      dateGroups.push(detail);
      // Sheet deadlines cannot be borrowed by strip quantities at the same thickness.
      if(group.unit==='sheet')byThickness[String(group.thickness)]=detail;
    }
    if(seen.size!==expected.size||['sheet','strip'].some(u=>!close(sums[u],raw.totals[u])))return fail();
    return {status:'verified',source:{...raw.source},byThickness,dateGroups};
  }
  const bangkokDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const productionDate=v=>new Date(v+'T00:00:00+07:00').toLocaleDateString('th-TH',{timeZone:'Asia/Bangkok',day:'numeric',month:'short',year:'2-digit'});
  function productionDateHTML(deadline){
    if(!deadline?.date)return '<span class="ss-production-date-pending">รอวันโหลด</span>';
    const overdue=deadline.date<bangkokDay(),unknown=deadline.missingQuantity+deadline.invalidQuantity;
    return `<strong class="${overdue?'ss-production-overdue':''}">ก่อน ${esc(productionDate(deadline.date))}</strong><small>ETD LOAD${overdue?' · เลยกำหนด':''}${unknown?' · ยังขาดวันโหลด '+number(unknown)+' แผ่น':''}</small>`;
  }
  function productionDatesDetailHTML(deadline){
    if(!deadline)return '';
    const rows=deadline.dates.map(d=>`<li><span>${esc(productionDate(d.date))}${d.date<bangkokDay()?' · เลยกำหนด':''}</span><b>${number(d.quantity)} แผ่น</b></li>`).join('');
    const pending=[deadline.missingQuantity?`ไม่ระบุวัน ${number(deadline.missingQuantity)} แผ่น`:'',deadline.invalidQuantity?`รูปแบบวันไม่ถูกต้อง ${number(deadline.invalidQuantity)} แผ่น`:''].filter(Boolean).join(' · ');
    const orders=deadline.customerDetails;
    return `<details class="ss-production-dates"><summary>วันโหลดที่พบ · ETD LOAD</summary>${rows?`<ul>${rows}</ul>`:'<p>ยังไม่พบวันที่ยืนยันได้</p>'}${pending?`<p>${pending}</p>`:''}<small>จำนวนเป็นส่วนที่ขาดของแผนนี้ ไม่ใช่ยอดโหลดทั้งหมด</small>${orders?.status==='verified'?productionOrderTableHTML(orders.rows):'<p>รายละเอียดลูกค้า / เอกสารยังรอชุดยืนยัน · ไม่เดาจากความหนา</p>'}</details>`;
  }
  function productionOrderTableHTML(rows){
    return `<div class="ss-production-orders-scroll" role="region" tabindex="0" aria-label="ลูกค้าและวันโหลดต้นทางของรายการที่ขาด"><table class="ss-production-orders"><thead><tr><th scope="col">ลูกค้า / เอกสาร</th><th scope="col">สินค้าที่ขาด</th><th scope="col">ETD LOAD ต้นทาง</th><th scope="col">เดือน / สถานะต้นทาง</th><th scope="col">จำนวนที่ขาด</th></tr></thead><tbody>${rows.map(r=>`<tr data-production-order="${esc(r.sourceRow+':'+r.itemIndex+':'+r.specKey)}"><th scope="row">${esc(r.customer||'ยังไม่ระบุลูกค้า')}<small>${esc(r.document||'ยังไม่ระบุเอกสาร')}</small></th><td>${number(r.t)} มม. · ${esc(r.grade)}<small>${number(r.w)} × ${number(r.l)} มม.</small></td><td>${esc(r.etdRaw.trim()?r.etdRaw:'ไม่ระบุ')}<small>${r.dateStatus==='dated'?(r.date<bangkokDay()?'เลยวันโหลดตามต้นทาง · ตรวจยืนยันกับฝ่ายขาย':'วันตามแผนต้นทาง'):r.dateStatus==='missing'?'ยังไม่ระบุวันโหลด':'รูปแบบวันต้นทางต้องตรวจ · ไม่แก้ปีให้เอง'}</small></td><td>${esc(r.sourceMonth)}<small>${esc(r.sourceStatus||'ยังไม่ระบุสถานะ')} · ${esc(({ready:'พร้อมโหลด',waiting:'รอผลิต',loaded:'โหลดแล้ว'})[r.goodsStatus]||r.goodsStatus||'ยังไม่ระบุสถานะสินค้า')}</small></td><td class="ss-num">${number(r.shortage)}<small>${r.unit==='sheet'?'แผ่น':'ชิ้นไม้แถบ'}</small></td></tr>`).join('')}</tbody></table></div>`;
  }
  function productionDateWarningsHTML(dates){
    if(dates.status!=='verified')return '';
    const groups=dates.dateGroups||Object.values(dates.byThickness),rows=groups.flatMap(g=>g.customerDetails?.status==='verified'?g.customerDetails.rows.filter(r=>r.dateStatus!=='dated'||r.date<bangkokDay()):[]);
    const pending=groups.some(g=>g.customerDetails?.status!=='verified'&&(g.date&&g.date<bangkokDay()||g.missingQuantity+g.invalidQuantity>0));
    if(!rows.length&&!pending)return '';
    return `<section class="ss-production-date-check" aria-label="รายการวันโหลดที่ควรตรวจยืนยันกับฝ่ายขาย"><h4>ตรวจวันโหลดกับฝ่ายขาย${rows.length?' · '+rows.length+' บรรทัดที่ขาด':''}</h4><p>วันที่เลยกำหนดอาจเป็นงานค้างหรือแผนที่ยังไม่ได้ปรับ ไม่ได้ยืนยันว่าลงวันผิด · คง ETD ต้นทางและวันแรกที่ต้องเสร็จไว้ ไม่เปลี่ยนสถานะโหลด</p>${rows.length?productionOrderTableHTML(rows):''}${pending?'<p role="status">บางความหนายังรอรายละเอียดลูกค้า / เอกสารที่ผูกกับแผนนี้ · ยังคงแสดงวันเก่าและยอดไม่ระบุวัน ไม่ใช้ชื่อจากรายการอื่นแทน</p>':''}</section>`;
  }
  function productionResultsHTML(m,settings=productionSettings,raw=m?.productionLoading){
    const original=allProduction(m),dates=productionDeadlines(m,original,raw),planner=window.AAFProductionPlanner;
    const view=planner?.build(original,settings,dates)||{status:'pending',reason:'ยังโหลดเครื่องมือประมาณการไม่ครบ'};
    if(view.status==='pending')return `<p class="ss-production-pending" role="status">ยังสรุปแผนผลิตไม่ได้: ${esc(view.reason)} · ไม่ใช้ศูนย์แทน</p>`;
    const units=u=>u==='sheet'?'แผ่น':'ชิ้นไม้แถบ',metric=(r,k,d=2)=>r.metrics===null?'—':number(r.metrics[k],d),total=view.sheetTotals;
    const excluded=`ไม่นำเกรด B / F มาสั่งผลิตในกล่องนี้ ${view.excluded.count} สเปก · ${number(view.excluded.byUnit.sheet)} แผ่น${view.excluded.byUnit.strip?' · '+number(view.excluded.byUnit.strip)+' ชิ้นไม้แถบ':''} — ตารางด้านบนยังแสดงครบตามเดิม`;
    const stats=`<div class="ss-all-production-totals"><div class="ss-all-production-stat"><span>ยอดที่นำมาวางแผนผลิต</span><strong data-all-production-total="sheet">${number(view.byUnit.sheet)}<small>แผ่น</small></strong>${view.byUnit.strip?`<small data-all-production-total="strip">ไม้แถบ ${number(view.byUnit.strip)} ชิ้น · รอฐานประมาณการ</small>`:''}</div><div class="ss-all-production-stat"><span>เทียบ 4×8 · หนา 2.5 มม.</span><strong data-production-total="eq2_5">${number(total.eq2_5)}<small>แผ่นเทียบ</small></strong></div><div class="ss-all-production-count"><strong>${view.rows.length}<small>สเปก</small></strong><span>${view.thickness.length} ความหนา · ${number(total.productionDays,3)} วันผลิต${view.pendingStripCount?' (เฉพาะแผ่น)':''}</span></div></div>`;
    const chips=view.thickness.map(t=>`<div class="ss-all-production-thickness"><b>${number(t.t)} มม.</b><span>${productionQuantity(t.byUnit)}</span>${productionDateHTML(t.deadline)}${productionDatesDetailHTML(t.deadline)}</div>`).join('');
    const table=view.rows.length?`<div class="ss-all-production-scroll" role="region" tabindex="0" aria-label="รายการวางแผนผลิตและประมาณการค่าไม้เชื้อเพลิง เลื่อนแนวนอนได้"><table class="ss-production-cost-table"><caption>รายละเอียดวางแผนผลิต · ${view.rows.length} สเปก · ไม่รวมเกรด B / F</caption><thead><tr><th scope="col">หนา / เกรด / ขนาด</th><th scope="col" class="ss-num">ต้องผลิตเพิ่ม</th><th scope="col">ต้องเสร็จ / วันโหลดแรก</th><th scope="col" class="ss-num">เทียบ 4×8<br>หนา 2.5</th><th scope="col" class="ss-num">ไม้ยูคา<br>ตัน</th><th scope="col" class="ss-num">เงินค่าไม้<br>บาท</th><th scope="col" class="ss-num">วันผลิต</th><th scope="col" class="ss-num">เชื้อเพลิง<br>ตัน</th><th scope="col" class="ss-num">เงินเชื้อเพลิง<br>บาท</th></tr></thead><tbody>${view.rows.map(r=>`<tr data-all-production-row="${esc(r.key)}"><th scope="row"><b>${number(r.t,3)} มม. · ${esc(r.grade)}</b><small>${number(r.w,3)} × ${number(r.l,3)} มม.</small></th><td class="ss-num ss-all-production-need">${number(r.shortage)}<small>${units(r.unit)}</small></td><td class="ss-production-date">${r.unit==='sheet'?productionDateHTML(r.deadline):'<span class="ss-production-date-pending">รอฐานไม้แถบ</span>'}</td><td class="ss-num">${metric(r,'eq2_5')}</td><td class="ss-num">${metric(r,'woodTonnes',3)}</td><td class="ss-num">${metric(r,'woodCost')}</td><td class="ss-num">${metric(r,'productionDays',3)}</td><td class="ss-num">${metric(r,'fuelTonnes',3)}</td><td class="ss-num">${metric(r,'fuelCost')}</td></tr>`).join('')}</tbody><tfoot><tr data-all-production-unit="sheet"><th scope="row">รวมประมาณการ · แผ่น</th><td class="ss-num">${number(view.byUnit.sheet)}</td><td></td><td class="ss-num">${number(total.eq2_5)}</td><td class="ss-num">${number(total.woodTonnes,3)}</td><td class="ss-num">${number(total.woodCost)}</td><td class="ss-num">${number(total.productionDays,3)}</td><td class="ss-num">${number(total.fuelTonnes,3)}</td><td class="ss-num">${number(total.fuelCost)}</td></tr>${view.byUnit.strip?`<tr data-all-production-unit="strip"><th scope="row">ไม้แถบแยกต่างหาก</th><td class="ss-num">${number(view.byUnit.strip)} ชิ้น</td><td colspan="7">ยังไม่รวมไม้แถบในประมาณการเงิน · รอฐานแปลงที่ยืนยัน</td></tr>`:''}</tfoot></table></div>`:'<p class="ss-all-production-empty">ไม่มีรายการต้องผลิตเพิ่มหลังแยกเกรด B / F ออกจากกล่องนี้</p>';
    const cash=`<div class="ss-production-cash"><div><span>เงินค่าไม้ยูคา</span><strong data-production-total="woodCost">฿ ${number(total.woodCost)}</strong><small>${number(total.woodTonnes,3)} ตัน × ${number(view.settings.woodPricePerTonne)} บาท</small></div><div><span>เงินค่าเชื้อเพลิง</span><strong data-production-total="fuelCost">฿ ${number(total.fuelCost)}</strong><small>${number(total.productionDays,3)} วัน × ${number(view.settings.fuelTonnesPerDay)} ตัน/วัน × ${number(view.settings.fuelPricePerTonne)} บาท</small></div><div class="ss-production-cash-total"><span>${view.pendingStripCount?'รวมส่วนแผ่นที่คำนวณได้':'เงินที่ต้องใช้รวม'}</span><strong data-production-total="totalCost">฿ ${number(total.totalCost)}</strong><small>ค่าไม้ยูคา + ค่าเชื้อเพลิง${view.pendingStripCount?' · ยังไม่ใช่ยอดครบทั้งกล่อง':''}</small></div></div>`;
    return `<p class="ss-production-exclusion">${excluded}</p>${stats}<p class="ss-all-production-warning" data-all-production-warning role="status">${esc(thicknessProductionWarning(m))}</p><p class="ss-production-date-source">${dates.status==='verified'?'แผนโหลดหน้า 09 อ่านเมื่อ '+esc(when(dates.source.capturedAt))+' · ใช้วัน ETD LOAD แรกของความหนาที่ขาด · ไม่ใช่ฟีดสด':esc(dates.reason)}</p>${productionDateWarningsHTML(dates)}${chips?`<div class="ss-all-production-thicknesses" aria-label="ยอดต้องผลิตแยกความหนาและวันโหลด">${chips}</div>`:''}${table}${cash}<p class="ss-all-production-note">ประมาณการเฉพาะค่าไม้และเชื้อเพลิง ไม่ใช่ต้นทุนผลิตทั้งหมด · วันผลิตเป็นทศนิยมตามกำลังผลิต ไม่ปัดขึ้น และยังไม่ใช่ตารางเดินเครื่อง</p><details class="ss-production-formula"><summary>ดูสูตรคำนวณ</summary><p>แผ่นเทียบ = จำนวนที่ขาด × กว้าง × ยาว ÷ (1,220 × 2,440) × ความหนา ÷ 2.5<br>ไม้ยูคา (ตัน) = แผ่นเทียบ × 7.29 ÷ 1,000 × 2.45<br>วันผลิต = แผ่นเทียบ ÷ กำลังผลิตต่อวัน · เงินเชื้อเพลิง = วันผลิต × เชื้อเพลิงต่อวัน × ราคาเชื้อเพลิง</p></details>`;
  }
  function allProductionHTML(m,context={}){
    const settings=context.settings||productionSettings,raw=Object.hasOwn(context,'productionLoading')?context.productionLoading:m?.productionLoading;
    const controls=Object.entries(productionSettingLabels).map(([key,[label,unit]])=>`<label>${label}<input type="number" inputmode="decimal" step="any" min="${key==='dailyCapacitySheets'?'0.000001':'0'}" data-production-setting="${key}" value="${esc(settings[key]??'')}" aria-label="${label} ${unit}"><small>${unit}</small></label>`).join('');
    return `<section class="ss-all-production" data-all-production-summary="planning-estimate" aria-label="สรุปยอดต้องผลิตเพิ่มทั้งหมด"><header class="ss-all-production-heading"><div><span>ภาพรวมงานผลิต</span><h3>สรุปยอดต้องผลิตเพิ่มทั้งหมด</h3><small>วางแผนเฉพาะรายการที่ต้องสั่งผลิต · ไม่รวมเกรด B / F</small></div><div class="ss-production-settings" role="group" aria-label="ปรับสมมติฐานค่าไม้และเชื้อเพลิง">${controls}</div></header><p class="ss-all-production-basis">ตามแผนที่บันทึก · ฐานสต๊อก ${esc(reportDay(m?.reportDate))} · รุ่น ${esc(m?.revision||'รอยืนยัน')} · รวมภาระทุกเดือนในแผน</p><div data-production-results aria-live="polite">${productionResultsHTML(m,settings,raw)}</div></section>`;
  }
  function repaintProductionResults(){
    const target=root?.querySelector('[data-production-results]');if(!target||!latest)return;
    target.innerHTML=productionResultsHTML(latest);
    const parsed=window.AAFProductionPlanner?.readSettings(productionSettings);
    root.querySelectorAll('[data-production-setting]').forEach(input=>input.setAttribute('aria-invalid',String(parsed?.invalidField===input.dataset.productionSetting)));
  }
  function editProductionSetting(event){
    const input=event.target.closest?.('[data-production-setting]');if(!input||!Object.hasOwn(productionSettings,input.dataset.productionSetting))return;
    productionSettings[input.dataset.productionSetting]=input.validity?.badInput?'invalid':input.value;repaintProductionResults();
  }
  function thicknessProductionWarning(m){
    const api=window.AAFOrderHeader;
    const allocation=api?.currentAllocationView?.(m?.currentAllocation,currentWarehouse(m),m?.currentMonthSold);
    return allocation?.status==='verified-allocation'
      ? 'เป็นยอดขาดตามแผนที่บันทึก ไม่ใช่คำสั่งผลิตใหม่ · ฐานรายงานตามวันที่ระบุ ไม่ใช่ตรวจนับคลัง ณ ขณะนี้'
      : 'ยังรอยืนยันสต๊อกล่าสุด/จุดตัดรายงานกับการโหลดสินค้า · ตัวเลขนี้เป็นยอดขาดจากแผนที่บันทึก ไม่ใช่ยอดผลิตล่าสุดที่ยืนยันแล้ว';
  }
  function thicknessProductionHTML(m,key){
    const result=thicknessProduction(m,key),shown=thicknessLabel(key),basis=`รายงานเมล ${reportDay(m.reportDate)} · รุ่น ${m.revision||'ยังไม่ระบุ'}`;
    const customerView=window.AAFStockProductionCustomers?.build(m);
    const customerHTML=(r,grade)=>window.AAFStockProductionCustomers?.renderSpec(customerView,{key:r.key,w:r.w,l:r.l,t:Number(key),grade,unit:r.unit,qty:r.qty})||'<div class="ss-production-customers-pending">รอยืนยันลูกค้าจากแผนจองชุดเดียวกัน</div>';
    const scope='รวมภาระทุกเดือนในแผนที่บันทึก ไม่ใช่เฉพาะเดือนนี้ และไม่ยืนยันว่าครอบคลุมออเดอร์ใหม่ทุกเดือน';
    const plan=m.reservationPlan,planIdentified=/^sha256:[a-f0-9]{64}$/.test(plan?.checksum||'')&&Number.isFinite(Date.parse(plan?.capturedAt));
    const source=planIdentified?' · อ่านต้นทางแผน '+when(plan.capturedAt):' · หลักฐานระบุชุดแผนยังไม่ครบ ยอดนี้อ่านจากค่าจองที่บันทึก';
return `<h4>ต้องผลิตเพิ่ม · ${esc(shown)} มม. · ตามแผนที่บันทึก</h4><p class="ss-production-basis">${esc(basis+source)}<br>${esc(scope)}</p><p class="ss-production-warning" data-thickness-production-warning="${esc(key)}" role="status">${esc(thicknessProductionWarning(m))}</p>${result.status==='pending'?`<p class="ss-production-pending" role="status">ยังยืนยันรายการต้องผลิตเพิ่มไม่ได้: ${esc(result.reason)}</p>`:!result.grades.length?`<p class="ss-production-empty">ไม่มีรายการต้องผลิตเพิ่มสำหรับความหนา ${esc(shown)} มม. ตามแผนที่บันทึก</p>`:`<div class="ss-production-grade-list">${result.grades.map(g=>`<div class="ss-production-grade" data-production-grade="${esc(g.grade)}"><h5><span>${esc(shown+' '+g.grade)}</span><b>${productionQuantity(g.byUnit)}</b></h5><ul>${g.specs.map(r=>`<li data-production-spec><span>${number(r.w,3)} × ${number(r.l,3)} มม.</span><b>${number(r.qty)} ${r.unit==='sheet'?'แผ่น':'ชิ้นไม้แถบ'}</b>${customerHTML(r,g.grade)}</li>`).join('')}</ul></div>`).join('')}</div><p class="ss-production-total"><strong>รวมต้องผลิตเพิ่ม · ${esc(shown)} มม.</strong><b>${productionQuantity(result.byUnit)}</b></p>${result.fractional?'<p class="ss-production-fraction">มียอดทศนิยมตามแผนจัดสรร เช่น ส่วนแบ่งเกรด MIX · ยังไม่ปัดเป็นคำสั่งผลิต</p>':''}`}<p class="ss-production-note">เป็นรายละเอียดของคอลัมน์ “จองต้องผลิตเพิ่ม” ไม่บวกซ้ำ · ไม่เอาของต่างขนาด/เกรด/ความหนามาหักกัน ไม่หัก Physical ซ้ำ</p>`;
  }
  function repaintThicknessProductionWarnings(){
    for(const node of root?.querySelectorAll('[data-thickness-production-warning]')||[])node.textContent=thicknessProductionWarning(latest);
    for(const node of root?.querySelectorAll('[data-all-production-warning]')||[])node.textContent=thicknessProductionWarning(latest);
  }
  function physicalCell(group,total){
    // A sheet and a strip are different units. Never use the legacy mixed qty
    // or an area-equivalent denominator to compute a physical count share.
    const line=(unit,label)=>{
      const qty=group.byUnit[unit].qty,denom=total.byUnit[unit].qty,share=denom>0?100*qty/denom:null;
      return `<span class="ss-physical-line">${label}${number(qty)} <small class="ss-physical-share" title="เทียบ Physical ทั้งคลัง · ${unit==='sheet'?'แผ่น':'ชิ้นไม้แถบ'} ${number(denom)}">${share===null?'—':number(share,2)+'%'}</small></span>`;
    };
    return '<td class="ss-num">'+(group.byUnit.sheet.count||!group.byUnit.strip.count?line('sheet',''):'')+(group.byUnit.strip.count?line('strip','ไม้แถบ '):'')+'</td>';
  }
  // Build exact-size children from the immutable warehouse rows, including
  // zero and retained rows. Only rotated edges group; allocation equivalence
  // (1200×2400 / 1220×2440) never changes actual dimensions here.
  function sizeBreakdown(m,key,grade,expected){
    const sizes=new Map(),sum=blank();
    for(const r of m.rows){
      if(String(Number(r.t))!==key||r.grade!==grade)continue;
      const [w,l]=[Number(r.w),Number(r.l)].sort((a,b)=>a-b),id=JSON.stringify([w,l,r.unit]);
      if(!sizes.has(id))sizes.set(id,{w,l,unit:r.unit,totals:blank()});
      add(sizes.get(id).totals,r);add(sum,r);
    }
    const same=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6;
    if(!sizes.size||!['sheet','strip'].every(u=>Object.keys(sum.byUnit[u]).every(f=>same(sum.byUnit[u][f],expected?.byUnit?.[u]?.[f])))||!['eq','eq4x8','stripEq','stripEq4x8'].every(f=>same(sum[f],expected?.[f])))return null;
    return [...sizes.values()].sort((a,b)=>a.w-b.w||a.l-b.l||a.unit.localeCompare(b.unit));
  }
  function groupTable(title,groups,label,total,detail=null){
    const agingCells=v=>stockQuantityCell(v,'aging90',false,'ss-aging-mail')+stockQuantityCell(v,'aging180',false,'ss-aging-mail')+stockQuantityCell(v,'agingOver180',false,'ss-aging-mail ss-aging-over');
    const quantities=v=>physicalCell(v,total)+stockQuantityCell(v,'committedQty')+stockQuantityCell(v,'reservedInStockQty',false,'ss-reserved-stock')+stockQuantityCell(v,'reservedProductionQty',false,'ss-reserved-production')+stockQuantityCell(v,'freeQty',true);
    const values=v=>cell(v.count)+quantities(v)+agingCells(v)+equivalents(v);
    const children=new Map(detail?.grades||[]);
    function gradeRow(k,shown,grade,totals,index){
      const code=JSON.stringify([k,grade]),expanded=expandedSizeGrades.has(code),id='ss-sizes-'+k.replaceAll('.','_')+'-'+index;
      const sizes=sizeBreakdown(detail.model,k,grade,totals);
      const rows=sizes?sizes.map(s=>`<tr data-native-size><th scope="row">${number(s.w,3)} × ${number(s.l,3)} · ${s.unit==='sheet'?'แผ่น':'ไม้แถบ'}</th>${quantities(s.totals)}</tr>`).join(''):'<tr><td colspan="6" role="status">ยอดย่อยขนาดยังไม่ตรงกับเกรด · รอตรวจข้อมูล</td></tr>';
      return `<tr data-thickness-grade="${esc(k)}" data-grade="${esc(grade)}"><th scope="row"><button type="button" class="ss-thickness-toggle" data-size-grade="${esc(code)}" aria-controls="${esc(id)}" aria-expanded="${expanded}"><span aria-hidden="true">${expanded?'▾':'▸'}</span> ${esc(shown+' '+grade)}</button></th>${values(totals)}</tr><tr class="ss-size-detail-row" id="${esc(id)}"${expanded?'':' hidden'}><td colspan="12"><table class="ss-native-sizes"><caption>ขนาดจริง · ${esc(shown+' '+grade)} · ส่วนย่อยของยอดด้านบน</caption><thead><tr>${['ขนาด (มม.) / หน่วย','Physical','จองรวม','จองมีของ','ต้องผลิตเพิ่ม','Free'].map(h=>'<th scope="col">'+esc(h)+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></td></tr>`;
    }
    const body=detail?groups.map(([k,v])=>{
      const id='ss-thickness-grades-'+k.replaceAll('.','_'),open=detail.expanded.has(k),shown=thicknessLabel(k),productionId='ss-thickness-production-'+k.replaceAll('.','_'),productionOpen=detail.productionExpanded.has(k);
return `<tbody><tr data-thickness-parent="${esc(k)}"><th scope="row"><button type="button" class="ss-thickness-toggle" data-thickness-toggle="${esc(k)}" aria-expanded="${open}" aria-controls="${esc(id)}" aria-label="${open?'ซ่อน':'แสดง'}เกรดความหนา ${esc(shown)} มม."><span class="ss-thickness-marker" aria-hidden="true">${open?'▾':'▸'}</span><span>${esc(shown)}</span></button></th>${values(v)}</tr></tbody><tbody class="ss-thickness-grades" id="${esc(id)}"${open?'':' hidden'}>${(children.get(k)||[]).map(([grade,totals],i)=>gradeRow(k,shown,grade,totals,i)).join('')}<tr data-thickness-production-control="${esc(k)}"><td colspan="12"><div class="ss-thickness-production-tools"><button type="button" class="ss-production-toggle" data-thickness-production-toggle="${esc(k)}" aria-expanded="${productionOpen}" aria-controls="${esc(productionId)}" aria-label="${productionOpen?'ซ่อน':'ดู'}ที่ต้องผลิตเพิ่ม ความหนา ${esc(shown)} มม." data-html2canvas-ignore>${productionOpen?'ซ่อน':'ดู'}ที่ต้องผลิตเพิ่ม</button></div><div class="ss-thickness-production" id="${esc(productionId)}"${productionOpen?'':' hidden'}>${thicknessProductionHTML(detail.model,k)}</div></td></tr></tbody>`;
    }).join(''):`<tbody>${groups.map(([k,v])=>`<tr><th scope="row">${esc(k)}</th>${values(v)}</tr>`).join('')}</tbody>`;
    return `<section class="ss-group"${detail?' data-warehouse-thickness-table tabindex="-1"':''}><div class="ss-group-heading"><h3>${title}</h3><small hidden data-internal-metadata>Aging เมล = ยอดต้นฉบับก่อนโยก</small></div>${detail?'<p class="ss-thickness-help">กดความหนา → เกรด → ขนาดจริง · % เทียบ Physical ทั้งคลังในหน่วยเดียวกัน</p>':''}<div class="ss-group-scroll" role="region" tabindex="0" aria-label="${esc(title)} 12 คอลัมน์ เลื่อนแนวนอนได้"><table><caption class="ss-sr">${title} · Aging เมลจากต้นฉบับ · ยอดเทียบขนาดคำนวณจาก Physical</caption><thead><tr><th scope="col" rowspan="2">${label}</th><th scope="col" rowspan="2" class="ss-num">สเปก</th><th scope="col" rowspan="2" class="ss-num">Physical<br><small>% ทั้งคลังตามหน่วย</small></th><th scope="col" rowspan="2" class="ss-num">จองรวม</th><th scope="col" rowspan="2" class="ss-num ss-reserved-stock">จองมีของ</th><th scope="col" rowspan="2" class="ss-num ss-reserved-production">จองต้องผลิตเพิ่ม</th><th scope="col" rowspan="2" class="ss-num">Free</th><th scope="colgroup" colspan="3" class="ss-num ss-aging-mail-group">Aging เมล</th><th scope="col" rowspan="2" class="ss-num ss-equivalent">เทียบ 4×8<br><small>หนาเดิม · เฉพาะแผ่น</small></th><th scope="col" rowspan="2" class="ss-num ss-equivalent">เทียบ 4×8<br><small>หนา 2.5 mm · เฉพาะแผ่น</small></th></tr><tr><th scope="col" class="ss-num ss-aging-mail">0–90</th><th scope="col" class="ss-num ss-aging-mail">91–180</th><th scope="col" class="ss-num ss-aging-mail ss-aging-over">&gt;180 วัน</th></tr></thead>${body}<tfoot><tr><th scope="row">รวม</th>${values(total)}</tr><tr class="ss-combined-total"><th scope="row" colspan="10">รวมเทียบแผ่น · รวมไม้แถบแล้ว<small>รวมเฉพาะหน่วยเทียบเดียวกัน ไม่บวกชิ้นกับแผ่นจริง</small></th><td class="ss-num ss-equivalent">${number(total.eq4x8+total.stripEq4x8,2)}<small>แผ่นเทียบ 4×8</small></td><td class="ss-num ss-equivalent">${number(total.eq+total.stripEq,2)}<small>แผ่นเทียบ 4×8 @ 2.5</small></td></tr></tfoot></table></div></section>`;
  }
  function thicknessClick(event){
    const size=event.target.closest?.('[data-size-grade]');
    if(size){
      const key=size.dataset.sizeGrade,panel=root.querySelector('#'+size.getAttribute('aria-controls'));
      if(!panel)return;
      const open=!expandedSizeGrades.has(key);open?expandedSizeGrades.add(key):expandedSizeGrades.delete(key);
      panel.hidden=!open;size.setAttribute('aria-expanded',String(open));size.querySelector('span').textContent=open?'▾':'▸';return;
    }
    const production=event.target.closest?.('[data-thickness-production-toggle]');
    if(production){
      const key=production.dataset.thicknessProductionToggle,panel=root.querySelector('#'+production.getAttribute('aria-controls'));
      if(!panel||!expandedThickness.has(key)||!latest?.thickness.some(([t])=>t===key))return;
      const open=!expandedThicknessProduction.has(key);open?expandedThicknessProduction.add(key):expandedThicknessProduction.delete(key);
      panel.hidden=!open;production.setAttribute('aria-expanded',String(open));production.setAttribute('aria-label',(open?'ซ่อน':'ดู')+'ที่ต้องผลิตเพิ่ม ความหนา '+thicknessLabel(key)+' มม.');production.textContent=(open?'ซ่อน':'ดู')+'ที่ต้องผลิตเพิ่ม';return;
    }
    const button=event.target.closest?.('[data-thickness-toggle]');if(!button)return;
    const key=button.dataset.thicknessToggle,body=root.querySelector('#'+button.getAttribute('aria-controls'));
    if(!body||!latest?.thickness.some(([t])=>t===key))return;
    const open=!expandedThickness.has(key);open?expandedThickness.add(key):expandedThickness.delete(key);
    body.hidden=!open;button.setAttribute('aria-expanded',String(open));
    button.setAttribute('aria-label',(open?'ซ่อน':'แสดง')+'เกรดความหนา '+thicknessLabel(key)+' มม.');
    const marker=button.querySelector('.ss-thickness-marker');if(marker)marker.textContent=open?'▾':'▸';
  }
  function memo(r,key,title){return `<div><b>${title}</b><div class="ss-text">${esc(r[key]||'—')}</div>${r[key+'At']?`<small>${esc(r[key+'By']||'ไม่ระบุผู้บันทึก')} · ${esc(when(r[key+'At']))}</small>`:''}</div>`;}
  function provenance(r){
    if(r.rawSource)return `ยอดเมล ${number(r.baseQty)} · Aging: ${agingKeys.map((k,i)=>agingLabels[i]+' = '+number(r[k])).join(' / ')} ${r.unit==='strip'?'ชิ้นไม้แถบ':'แผ่น'}`;
    if(r.retained)return 'เก็บรายการสินค้าเดิม · ไม่พบในเมลวันนี้ · ยอดเมลและ Aging = 0 · ยังคงรหัส ราคา หมายเหตุและการติดตาม';
    return 'สเปกหลังโยก/ต้องผลิต — ไม่มี SKU หรือ Aging ของตัวเองในเมลต้นฉบับ';
  }
  // Existing report chart, kept dependency-free so it also renders in long PNG exports.
  const agingPalette=['#0072B2','#E69F00','#009E73','#D55E00','#CC79A7','#56B4E9','#F0E442','#000000','#6A3D9A','#1B9E77','#E31A1C','#A6761D','#1F78B4','#B15928','#33A02C','#7570B3'];
  function rawAgingDetail(m){
    const t=m.total,mixed=t.byUnit?.strip.count>0;
    const cells=m.aging.map((n,i)=>{
      if(!mixed)return `<div><small>${agingLabels[i]}</small><b>${number(n)}</b><span>${t.agingBaseQty?number(n/t.agingBaseQty*100,1):'0'}%</span></div>`;
      const sheet=t.byUnit.sheet,strip=t.byUnit.strip,key=agingKeys[i];
      return `<div><small>${agingLabels[i]}</small><b>${number(sheet[key])}</b><span>แผ่น · ${sheet.agingBaseQty?number(sheet[key]/sheet.agingBaseQty*100,1):'0'}%</span><small>ไม้แถบ ${number(strip[key])} ชิ้น · ${strip.agingBaseQty?number(strip[key]/strip.agingBaseQty*100,1):'0'}%</small></div>`;
    }).join('');
    const basis=mixed?'ฐาน Aging เมลต้นฉบับแยกหน่วย '+stockQuantityText(t,'agingBaseQty'):'ฐาน Aging '+number(m.aging.reduce((a,b)=>a+b,0))+' / ยอดเมลต้นฉบับ '+number(t.agingBaseQty)+' หน่วย';
    return `<details class="ss-aging-raw"><summary>ดู Aging ต้นฉบับจากเมล · ไม่เปลี่ยนข้อมูล</summary><div class="ss-aging-grid">${cells}</div><p>${basis}</p><p>ไม้แผ่นตามขนาดก่อนโยก ${number(m.agingEquivalent.reduce((a,b)=>a+b,0))} แผ่นเทียบ 4×8 · ไม่รวมไม้แถบ</p></details>`;
  }
  function agingPanel(m){
    const p=m.postTransferAging;
    if(!p||!['verified','adjusted'].includes(p.status))return `<div class="ss-aging" data-aging-projection="pending"><h3>Aging หลังโยก · เทียบ 4×8</h3><p class="ss-aging-pending" role="status">รอตรวจฐาน Aging หลังโยก: ${esc(p?.reason||'ข้อมูลไม่ครบ')} · ยังไม่แสดงยอดแทนด้วยศูนย์</p>${rawAgingDetail(m)}</div>`;
    const totals=p.projected;
    const adjustment=p.status==='adjusted'?`<div class="ss-aging-adjustment"><b>ยอดปรับ Physical ที่ยังไม่ทราบอายุ ${number(p.checks.adjustmentRows)} สเปก · ไม่นำใส่ช่วง Aging</b><span>ยอดปรับสุทธิ: ไม้แผ่น ${number(p.unagedAdjustment.sheet.qty)} แผ่น / ${number(p.unagedAdjustment.sheet.eq4x8)} แผ่นเทียบ · ไม้แถบ ${number(p.unagedAdjustment.strip.qty)} ชิ้น / ${number(p.unagedAdjustment.strip.eq4x8)} แผ่นเทียบ</span><span>รวม Aging ${number(totals.eq4x8)} + ยอดปรับสุทธิ ${number(p.unagedAdjustment.eq4x8)} = Physical ${number(p.physical.eq4x8)} แผ่นเทียบ 4×8</span></div>`:'';
    const cards=[['ไม้แผ่นหลังโยก',totals.sheet.eq4x8,number(totals.sheet.qty)+' แผ่นจริง','sheet'],['ไม้แถบ · แยกจากไม้แผ่น',totals.strip.eq4x8,number(totals.strip.qty)+' ชิ้นจริง','strip'],['รวม Aging หลังโยก',totals.eq4x8,p.status==='verified'?'ตรงกับกล่องสต๊อกจริง':'ยังไม่รวมยอดปรับที่ไม่ทราบอายุ','combined']].map(([label,value,hint,kind])=>`<div class="ss-aging-basis ss-aging-basis-${kind}"><span>${label}</span><b>${number(value)}</b><small>แผ่นเทียบ 4×8 · ${hint}</small></div>`).join('');
    return `<div class="ss-aging" data-aging-projection="${p.status}"><h3>Aging หลังโยก · ฐานเดียวกับสต๊อกจริง</h3><div class="ss-aging-basis-grid">${cards}</div>${agingChart(p)}${adjustment}${rawAgingDetail(m)}</div>`;
  }
  function agingChart(p){
    const groups=p.byThickness.slice().sort((a,b)=>Number(a.t)-Number(b.t)).filter(g=>g.sheet.some(v=>v>0)).map((g,i)=>({t:g.t,values:g.sheet,color:agingPalette[i%agingPalette.length]}));
    const max=Math.max(...p.buckets.flatMap(b=>[b.sheet.eq4x8,b.strip.eq4x8]),1),width=760,height=270,left=108,right=18,top=22,bottom=46,innerW=width-left-right,innerH=height-top-bottom;
    const gap=14,slotW=(innerW-gap*(agingLabels.length-1))/agingLabels.length,barW=slotW*.66,stripW=slotW*.23,bars=[];
    for(let i=0;i<agingLabels.length;i++){
      let offset=0;
      for(const g of groups){const v=g.values[i]||0;if(v<=0)continue;const h=v/max*innerH,y=top+innerH-offset-h,x=left+i*(slotW+gap);bars.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barW.toFixed(2)}" height="${h.toFixed(2)}" rx="2" fill="${g.color}"><title>${esc(agingLabels[i])} · ไม้แผ่น ${esc(thicknessLabel(g.t))} mm หลังโยก · ${number(v)} แผ่นเทียบ 4×8</title></rect>`);offset+=h;}
      const strip=p.buckets[i].strip,v=strip.eq4x8;if(v>0){const h=v/max*innerH,x=left+i*(slotW+gap)+slotW-stripW;bars.push(`<rect class="ss-aging-strip-bar" x="${x.toFixed(2)}" y="${(top+innerH-h).toFixed(2)}" width="${stripW.toFixed(2)}" height="${h.toFixed(2)}" rx="2" fill="#496c65" stroke="#173d34" stroke-dasharray="3 2"><title>${esc(agingLabels[i])} · ไม้แถบ ${number(strip.qty)} ชิ้น = ${number(v)} แผ่นเทียบ 4×8</title></rect>`);}
    }
    const ticks=[0,.25,.5,.75,1].map(f=>{const y=top+innerH-innerH*f;return `<line x1="${left}" x2="${width-right}" y1="${y.toFixed(2)}" y2="${y.toFixed(2)}" class="ss-aging-gridline"/><text x="${left-10}" y="${(y+4).toFixed(2)}" text-anchor="end" class="ss-aging-axis">${number(max*f,0)}</text>`;}).join('');
    const labels=agingLabels.map((label,i)=>`<text x="${(left+i*(slotW+gap)+slotW/2).toFixed(2)}" y="${height-14}" text-anchor="middle" class="ss-aging-label">${esc(label.replace(' วัน',''))}</text>`).join('');
    const insights=agingLabels.map((label,i)=>{let best=null;for(const g of groups){const v=g.values[i]||0;if(!best||v>best.value)best={t:g.t,value:v};}return `<div><span>${esc(label)}</span><b>${best&&best.value?esc(thicknessLabel(best.t))+' mm · '+number(best.value)+' แผ่นเทียบ':'ไม่มีแผ่น'}</b></div>`;}).join('');
    const legend=groups.map(g=>`<span><i style="background:${g.color}"></i>${esc(thicknessLabel(g.t))} mm</span>`).join('');
    const buckets=p.buckets.map((b,i)=>`<div><small>${agingLabels[i]}</small><b>${number(b.eq4x8)}</b><span>แผ่นเทียบ 4×8</span><small>ไม้แผ่น ${number(b.sheet.eq4x8)} · ไม้แถบ ${number(b.strip.eq4x8)}</small></div>`).join('');
    return `<div class="ss-aging-chart"><h4>แท่งใหญ่: ไม้แผ่นแยกความหนาหลังโยก · แท่งเล็กขอบประ: ไม้แถบ · ทุกแท่งใช้หน่วยแผ่นเทียบ 4×8</h4><div class="ss-aging-chart-main"><div><svg class="ss-aging-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="กราฟ Aging หลังโยก แยกไม้แผ่นตามความหนาและไม้แถบ เทียบพื้นที่ 1220 × 2440 มม.">${ticks}<line x1="${left}" x2="${left}" y1="${top}" y2="${top+innerH}" class="ss-aging-axisline"/><line x1="${left}" x2="${width-right}" y1="${top+innerH}" y2="${top+innerH}" class="ss-aging-axisline"/>${bars.join('')}${labels}</svg></div><div class="ss-aging-insights"><h4>ไม้แผ่น · ความหนาที่สูงสุดในแต่ละช่วง</h4>${insights}</div></div><div class="ss-aging-legend">${legend}<span><i class="ss-aging-strip-key"></i>ไม้แถบ · แท่งแยก</span></div><div class="ss-aging-grid ss-aging-projected-buckets">${buckets}</div><div class="ss-aging-total">รวม Aging หลังโยก ${number(p.projected.eq4x8)} แผ่นเทียบ 4×8${p.status==='verified'?' · ตรงกับกล่องสต๊อกจริง':' · ไม่รวมยอดปรับที่ยังไม่ทราบอายุ'}</div></div>`;
  }
  const display=v=>v===null||v===undefined?'—':number(v);
  const quantityText=b=>b?number(b.sheet||0)+' แผ่น'+(b.strip?' · ไม้แถบ '+number(b.strip)+' ชิ้น':''):'—';
  const reportMoney=b=>{
    if(!b)return '—';
    const value=b.valueTHB??((b.coverage?.valuedSpecCount||b.coverage?.knownRowCount)?b.knownValueTHB:null);
    return value===null?'ยังระบุมูลค่าไม่ได้':'฿ '+number(value)+(b.coverage?.complete?'':' · เฉพาะที่มีราคา');
  };
  function priceCoverage(b,group=''){
    if(!b)return '';
    const specs=b.unpricedSpecs||[],fx=b.coverage?.missingFxSpecCount||0;
    if(!specs.length&&!fx)return b.coverage?.complete?'<small>ราคาครบทุกสเปกในกลุ่มนี้</small>':'<small>มูลค่ายังไม่ครบ · ไม่ตีรายการที่ไม่มีราคาเป็นศูนย์</small>';
    return `<details class="ss-price-gaps" data-stock-gap-group="${esc(group)}"><summary>ยังไม่มีราคา ${specs.length} สเปก${fx?' · ขาดเรท '+fx+' สเปก':''}</summary>${specs.map(r=>`<div><span>${esc(thicknessLabel(r.t)+' '+r.grade+' · '+number(r.w)+' × '+number(r.l))}</span><b>${number(r.qty)} ${r.unit==='strip'?'ชิ้น':'แผ่น'}</b></div>`).join('')}${specs.length?'<a href="#stock-mail-prices">ดูตารางราคาประเมินท้ายหน้า</a>':''}</details>`;
  }
  function soldLoadingBreakdown(summary){
    const sold=summary?.sold,p=summary?.partition;
    const valid=b=>b&&['sheet','strip'].every(unit=>typeof b[unit]==='number'&&Number.isFinite(b[unit])&&b[unit]>=0);
    const total=valid(sold?.byUnit)?sold.byUnit:null,loaded=valid(sold?.loaded?.byUnit)?sold.loaded.byUnit:null;
    const inStock=p?.status==='verified'&&valid(p.sold?.inStock?.byUnit)?p.sold.inStock.byUnit:null;
    const toProduce=p?.status==='verified'&&valid(p.sold?.toProduce?.byUnit)?p.sold.toProduce.byUnit:null;
    const units=['sheet','strip'],epsilon=0.000001;
    const remaining=total&&loaded&&units.every(unit=>total[unit]>=loaded[unit])?Object.fromEntries(units.map(unit=>[unit,Number((total[unit]-loaded[unit]).toFixed(6))])):null;
    const reconciled=!!(remaining&&inStock&&toProduce&&units.every(unit=>Math.abs(remaining[unit]-inStock[unit]-toProduce[unit])<epsilon));
    const reason=!remaining?'ยังตรวจยอดรอโหลดไม่ได้ · รอยอดขายทั้งหมดและยอดโหลดที่ถูกต้อง':!inStock||!toProduce?'รอยืนยันส่วนมีของในสต๊อกและต้องผลิตเพิ่ม':!reconciled?'ยอดแยกยังไม่ตรงกับยอดรอโหลด · กรุณาตรวจข้อมูลจัดสรร':'';
    return {loaded,remaining,inStock,toProduce,reconciled,reason};
  }
  function soldLoadingHTML(summary){
    const b=soldLoadingBreakdown(summary);
    return `<div class="ss-sold-quantity-split ss-sold-loading-breakdown" aria-label="ยอดขายแยกการโหลด"><div class="ss-loaded-total"><span>โหลดออกแล้ว</span><b>${quantityText(b.loaded)}</b></div><section class="ss-awaiting-load" aria-label="เหลือรอโหลดและส่วนประกอบ"><div class="ss-awaiting-total"><span>เหลือรอโหลด</span><b>${quantityText(b.remaining)}</b></div><small>ยอดขายทั้งหมด − โหลดออกแล้ว</small><div class="ss-awaiting-subsets"><small>แยกจากยอดเหลือรอโหลด</small><div><span>มีของในสต๊อก</span><b>${quantityText(b.inStock)}</b></div><div><span>ต้องผลิตเพิ่ม</span><b>${quantityText(b.toProduce)}</b></div></div>${b.reconciled?'<small class="ss-loading-equation">มีของ + ต้องผลิต = เหลือรอโหลด</small>':`<small class="ss-loading-warning" role="alert">${esc(b.reason)}</small>`}</section></div>`;
  }
  // Commercial money comes only from actual sale rows, never the stock catalog.
  // The pending bucket is not total sales minus an estimated stock valuation.
  const validSaleMoney=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
  const nearSaleMoney=(a,b)=>validSaleMoney(a)&&validSaleMoney(b)&&Math.abs(a-b)<=Math.max(.005,Math.max(a,b)*1e-10);
  function soldSettlementState(sold){
    const s=sold?.settlement,byCurrency=s?.byCurrency||{},sales=sold?.byCurrency||{};
    const codes=['THB','USD'].filter(code=>Object.hasOwn(sales,code)||Object.hasOwn(byCurrency,code));
    const currencies=codes.map(code=>{
      const b=byCurrency[code],valid=b&&['sales','received','outstanding','unallocated'].every(k=>validSaleMoney(b[k]));
      const matchesSales=!!(valid&&nearSaleMoney(b.sales,sales[code]));
      return {code,b,matchesSales,reconciled:!!(matchesSales&&nearSaleMoney(b.sales,b.received+b.outstanding+b.unallocated))};
    });
    const unsupported=[...Object.keys(sales),...Object.keys(byCurrency)].some(code=>!['THB','USD'].includes(code));
    const reconciled=!!(s&&currencies.length&&!unsupported&&currencies.every(c=>c.reconciled));
    const totalsValid=s&&['knownReceivedTHB','knownOutstandingTHB','unallocatedTHB'].every(k=>validSaleMoney(s[k]));
    const equivalentReconciled=!!(totalsValid&&nearSaleMoney(sold?.valueTHB,s.knownReceivedTHB+s.knownOutstandingTHB+s.unallocatedTHB));
    const complete=!!(s?.complete===true&&sold?.coverage?.complete===true&&reconciled&&equivalentReconciled&&currencies.every(c=>c.b.unallocated===0)&&s.unallocatedTHB===0);
    return {s,currencies,reconciled,complete};
  }
  function soldSettlementHTML(sold){
    const state=soldSettlementState(sold),{s,complete}=state;
    const hasCount=(c,kind)=>[kind+'OrderCount',kind+'RowCount'].some(k=>typeof c?.[k]==='number'&&Number.isFinite(c[k])&&c[k]>0);
    // Partial zero is not evidence of no receipts. It needs explicit coverage;
    // never infer cash received from a paid/loaded status or a remaining balance.
    const known=(value,kind,c)=>validSaleMoney(value)&&(value>0||complete||hasCount(c,kind));
    const native=(field,kind)=>state.currencies.filter(({b})=>known(b?.[field],kind,b?.coverage)).map(({code,b})=>`${code} ${number(b[field])}`).join(' · ');
    const amount=(field,kind)=>known(s?.[field],kind,s?.coverage)?'฿ '+number(s[field])+(complete?'':' · ยอดที่ยืนยันได้บางส่วน'):'ยังยืนยันไม่ได้';
    const row=(field,kind,title)=>{const source=native(kind,kind);return `<div class="ss-settlement-${kind}"><span>${title}</span><b>${amount(field,kind)}</b>${source?`<small>ต้นทาง ${source}${complete?'':' · เฉพาะยอดที่ยืนยันได้'}</small>`:''}</div>`;};
    const unallocatedNative=native('unallocated','unallocated'),unallocated=validSaleMoney(s?.unallocatedTHB)&&s.unallocatedTHB>0?'฿ '+number(s.unallocatedTHB):'ยังระบุยอดไม่ได้';
    const hasUnallocated=state.currencies.some(({b})=>validSaleMoney(b?.unallocated)&&b.unallocated>0);
    const unknown=!complete&&(!state.reconciled||hasUnallocated)?`<div class="ss-settlement-unallocated"><span>ยอดขายที่ยังแยกรับแล้ว / รอรับไม่ได้</span><b>${unallocated}</b>${unallocatedNative?`<small>ต้นทาง ${unallocatedNative}</small>`:''}<small>ยังไม่ใช่ยอดค้างรับที่ยืนยันแล้ว · ไม่ถือว่ารับครบหรือใช้ 0 แทน</small></div>`:'';
    const warning=!s?'ยังไม่มีหลักฐานรับเงินที่ตรงกับชุดยอดขายนี้':!state.reconciled?'หลักฐานมูลค่ายังตรวจยอดรวมไม่ครบหรือไม่ตรงกัน · ยังไม่ยืนยันยอดรับเงินครบ':!complete?'หลักฐานรับเงินยังไม่ครบทุกออเดอร์ · แสดงเฉพาะส่วนที่ยืนยันได้':'';
    const equation=state.reconciled?`<small class="ss-settlement-equation">${complete?'มูลค่าการขาย = รับเงินแล้ว + เหลือรอรับเงิน':'เฉพาะมูลค่าที่มีหลักฐาน: รับแล้ว + รอรับ + ยังไม่ยืนยันการรับเงิน = มูลค่าการขาย'}</small>`:'';
    const reasons={
      'domestic-vat-basis-unconfirmed':'ยอดในประเทศยังไม่ยืนยันฐาน VAT',
      'ambiguous-current-cash-details':'รายละเอียดรับเงินปัจจุบันยังไม่ชัดเจน',
      'current-cash-details-missing':'ยังไม่มีรายละเอียดรับเงินปัจจุบัน',
      'goods-only-excludes-document-adjustments':'มูลค่าสินค้าไม่รวมค่าธรรมเนียมหรือรายการปรับในเอกสาร',
      'master-contract-cash-allocation-unconfirmed':'ยังยืนยันการแบ่งยอดรับเงินจากสัญญา / Invoice หลักมาออเดอร์นี้ไม่ได้',
      'lc-obtained-is-not-cash-settlement':'การได้ LC ยังไม่ใช่หลักฐานรับเงินสด',
      'received-date-in-future':'วันรับเงินอยู่ในอนาคต ต้องตรวจหลักฐาน',
      'receipt-date-disagrees-between-current-sources':'วันที่รับเงินจากต้นทางปัจจุบันไม่ตรงกัน',
      'deposit-allocation-or-invoice-basis-unconfirmed':'ยังไม่ยืนยันการจัดสรรมัดจำหรือฐานยอด Invoice',
      'deposit-history-unconfirmed':'ประวัติมัดจำยังไม่ยืนยัน',
      'received-date-unconfirmed-not-invented':'ยังไม่ยืนยันวันรับเงิน จึงไม่ใส่วันที่เอง',
      'old-source-receipt-year-retained':'คงปีรับเงินตามต้นทางเดิมไว้ รอตรวจยืนยัน',
      'source-payment-note-review':'ต้องตรวจหมายเหตุการรับเงินต้นทาง',
      'remaining-cash-receivable-unconfirmed':'ยังไม่ยืนยันยอดเงินที่เหลือรอรับ',
      'receipt-or-net-outstanding-amount-unconfirmed':'ยังไม่ยืนยันยอดรับแล้วหรือยอดคงค้างสุทธิ'
    };
    const unconfirmedOrders=(Array.isArray(s?.orders)?s.orders:[]).filter(o=>o&&typeof o==='object'&&validSaleMoney(o.unconfirmedAmount)&&o.unconfirmedAmount>0);
    const details=unconfirmedOrders.length?`<details class="ss-settlement-details" data-stock-gap-group="sold-settlement-unknown"><summary>ดูรายการรับเงินที่ยังไม่ยืนยัน · ${number(unconfirmedOrders.length)} ออเดอร์</summary>${unconfirmedOrders.map(o=>{
      const explanation=[...new Set((Array.isArray(o.reasons)?o.reasons:[]).map(reason=>Object.hasOwn(reasons,reason)?reasons[reason]:'รอตรวจหลักฐานการรับเงินของออเดอร์นี้'))];
      const value=validSaleMoney(o.unconfirmedAmount)&&o.unconfirmedAmount>0&&['THB','USD'].includes(o.currency)?o.currency+' '+number(o.unconfirmedAmount):'ยังระบุยอดไม่ได้';
      return `<div><b>${esc(o.ref||o.orderKey||'ไม่ระบุเลขใบขาย')}</b>${o.customer?`<span>${esc(o.customer)}</span>`:''}<span>ส่วนที่ยังไม่ยืนยัน: ${value}</span><small>${esc(explanation.length?explanation.join(' · '):'รอตรวจหลักฐานการรับเงินของออเดอร์นี้')}</small></div>`;
    }).join('')}</details>`:'';
    const basis=s?.valueBasis==='product-line-sale-value'?'รับแล้ว / รอรับตามบันทึก Sales เฉพาะส่วนมูลค่าสินค้า · ไม่ใช่การยืนยันยอดเงินเข้าบัญชีธนาคาร':'รับแล้ว / รอรับอิงหลักฐานจาก Sales · ไม่ใช่การยืนยันยอดเงินเข้าบัญชีธนาคาร';
    return `<div class="ss-sales-settlement" aria-label="การรับเงินของยอดขาย"><small>แยกตามหลักฐานการรับเงิน · ไม่อิงสถานะโหลด</small>${row('knownReceivedTHB','received','รับเงินแล้ว')}${row('knownOutstandingTHB','outstanding','เหลือรอรับเงิน')}${unknown}${equation}${warning?`<small class="ss-sales-value-warning" role="status">${warning}</small>`:''}${details}<small class="ss-settlement-basis">${basis}</small></div>`;
  }
  function actualSaleMoneyText(b){
    const value=validSaleMoney(b?.valueTHB)?b.valueTHB:b?.coverage?.knownRowCount>0&&validSaleMoney(b?.knownValueTHB)?b.knownValueTHB:null;
    return value===null?'ยังระบุมูลค่าไม่ได้':'฿ '+number(value)+(b?.coverage?.complete?'':' · ยอดที่ยืนยันได้บางส่วน');
  }
  function soldSalesValuesHTML(summary){
    const breakdown=soldLoadingBreakdown(summary),pending=summary?.sold?.paidUnloaded;
    const validPending=breakdown.remaining&&pending?.byUnit&&['sheet','strip'].every(unit=>typeof pending.byUnit[unit]==='number'&&Number.isFinite(pending.byUnit[unit])&&Math.abs(pending.byUnit[unit]-breakdown.remaining[unit])<0.000001);
    const money=actualSaleMoneyText;
    const coverage=b=>{
      if(!b)return '<small class="ss-sales-value-warning">รอข้อมูลราคาขายจริง · ไม่ใช้ราคาสต๊อกแทน</small>';
      const c=b.coverage||{},issues=[];
      if(c.unknownRowCount>0)issues.push('รอราคาขายหรือสกุลเงิน '+number(c.unknownRowCount)+' รายการ');
      if(c.missingFxRowCount>0)issues.push('รออัตราแลกเปลี่ยน '+number(c.missingFxRowCount)+' รายการ');
      if(!c.complete&&!issues.length)issues.push('มูลค่ายังไม่ครบ · รอข้อมูลราคาขาย');
      const sourceCurrencies=c.missingFxRowCount>0?Object.entries(b.byCurrency||{}).filter(([code,value])=>code!=='THB'&&typeof value==='number'&&Number.isFinite(value)&&value>=0).map(([code,value])=>esc(code)+' '+number(value)).join(' · '):'';
      return issues.length?`<small class="ss-sales-value-warning">${issues.join(' · ')} · ไม่ตีเป็นศูนย์</small>${sourceCurrencies?`<small>ยอดต้นทางที่ยังแปลงไม่ครบ: ${sourceCurrencies}</small>`:''}`:'<small>มูลค่าตามราคาขายจริงครบกลุ่มนี้</small>';
    };
    const native=['THB','USD'].filter(code=>validSaleMoney(summary?.sold?.byCurrency?.[code])).map(code=>`<span>${code} ${number(summary.sold.byCurrency[code])}</span>`).join('');
    const fx=validSaleMoney(summary?.sold?.byCurrency?.USD)&&summary.sold.byCurrency.USD>0?'<small class="ss-sales-fx-basis">ยอดรวมบาทรวม USD ที่แปลงด้วยเรทอ้างอิง · เป็นยอดเทียบ ไม่ใช่ยอดเงินบาทที่ธนาคารรับจริง</small>':'';
    const goodsBasis=summary?.sold?.settlement?.valueBasis==='product-line-sale-value'?'<small class="ss-sales-goods-basis">ฐานมูลค่าสินค้า: ราคาขายจริง × จำนวน ก่อนค่าธรรมเนียม / ค่าใช้จ่ายที่ไม่ใช่สินค้าและใบลดหนี้ · ยอดในประเทศยังไม่ยืนยันฐาน VAT</small>':'';
    return `<div class="ss-sold-sales-values" aria-label="มูลค่าการขายจากราคาขายจริง"><div class="ss-sales-total-value"><span>มูลค่าการขาย</span><b>${money(summary?.sold)}</b>${native?`<div class="ss-sales-native" aria-label="มูลค่าการขายแยกสกุลเงินต้นทาง">${native}</div>`:''}${coverage(summary?.sold)}${fx}</div>${soldSettlementHTML(summary?.sold)}<details class="ss-sales-pending-value" data-stock-gap-group="sold-waiting-value"><summary>มูลค่ารอโหลด · ${quantityText(breakdown.remaining)}</summary><b>${money(validPending?pending:null)}</b>${validPending?coverage(pending):'<small class="ss-sales-value-warning">รอตรวจยอดขายรอโหลดให้ตรงกับยอดขายทั้งหมด − โหลดออกแล้ว</small>'}<small>ส่วนหนึ่งของยอดขายรวม · รวมมีของและต้องผลิตเพิ่ม · ไม่ใช่ยอดเงินรอรับ</small></details>${goodsBasis}<small class="ss-sales-value-basis">ราคาขายจริงรายออเดอร์ · ไม่ใช่มูลค่าสต๊อกหรือยอดเงินรับจริง</small></div>`;
  }
  // Presentation only: use the same verified buckets as the expanded report.
  // Unknown/partial money stays visible even when the supporting detail is closed.
  function overviewCoverage(b,sale=false){
    if(!b)return '<small class="ss-overview-warning">รอยืนยันข้อมูล · ไม่ใช้ 0 แทน</small>';
    if(b.coverage?.complete)return '';
    const c=b.coverage||{},parts=[];
    const missing=sale?c.unknownRowCount:(b.unpricedSpecs?.length||0),fx=sale?c.missingFxRowCount:c.missingFxSpecCount;
    if(missing)parts.push('รอราคา/สกุลเงิน '+number(missing)+(sale?' รายการ':' สเปก'));
    if(fx)parts.push('รอเรท '+number(fx)+(sale?' รายการ':' สเปก'));
    return `<small class="ss-overview-warning">${parts.join(' · ')||'มูลค่ายังไม่ครบ'} · ไม่ตีส่วนที่ขาดเป็นศูนย์</small>`;
  }
  const overviewRow=(label,value,extra='')=>`<div class="ss-overview-row ${extra}"><span>${label}</span><b>${value}</b></div>`;
  function overviewSettlement(sold){
    const state=soldSettlementState(sold),{s,complete}=state;
    const known=(field,kind)=>validSaleMoney(s?.[field])&&(s[field]>0||complete||['OrderCount','RowCount'].some(suffix=>s?.coverage?.[kind+suffix]>0));
    const money=(field,kind)=>known(field,kind)?'฿ '+number(s[field]):'ยังยืนยันไม่ได้';
    const unallocated=!complete&&(!state.reconciled||state.currencies.some(({b})=>b?.unallocated>0));
    return `<div class="ss-overview-receipts">${overviewRow('รับแล้วตามหลักฐาน',money('knownReceivedTHB','received'))}${overviewRow('รอรับที่ยืนยันได้',money('knownOutstandingTHB','outstanding'))}${unallocated?overviewRow('ยังแยกรับแล้ว / รอรับไม่ได้',s?.unallocatedTHB>0?'฿ '+number(s.unallocatedTHB):'ยังระบุไม่ได้','ss-overview-warning'):''}${!complete?'<small class="ss-overview-warning">หลักฐานรับเงินยังไม่ครบ · ไม่ใช่ยอดยืนยันจากธนาคาร</small>':''}</div>`;
  }
  function renderCardOverview(id,label,note,b,summary,m){
    const p=summary?.partition,verified=p?.status==='verified';
    const main=id==='reserved'&&verified?p.reserved.demand:b;
    const title=id==='reserved'&&verified?'ยอดจองอื่นทั้งหมด':label;
    let money=id==='sold'?actualSaleMoneyText(main):reportMoney(main),coverage=overviewCoverage(main,id==='sold');
    if(id==='physical'&&!summary){
      const c=m?.savedCatalog,totals=c?['sheet','strip'].map(unit=>c.totals[unit]):null;
      const unknown=totals?.some(t=>t.unknown>0),priced=totals?.some(t=>t.pricedRows>0);
      money=totals&&(!unknown||priced)?'฿ '+number(totals.reduce((sum,t)=>sum+t.known,0))+(unknown?' · เฉพาะที่มีราคา':''):'ยังระบุมูลค่าไม่ได้';
      coverage=!c?'<small class="ss-overview-warning">รอยืนยันชุดราคาสต๊อก</small>':unknown?'<small class="ss-overview-warning">มีรายการรอราคา/เรท · ยังไม่รวมในมูลค่า</small>':'';
    }
    const moneyLabel=id==='sold'?'มูลค่าการขาย · ราคาขายจริง':id==='reserved'&&verified?'มูลค่าจองรวม · ราคาประเมิน รวมต้องผลิต':'มูลค่าสต๊อก · ราคาประเมิน';
    let breakdown='';
    if(id==='physical'&&m?.total){
      const t=m.total;
      breakdown=overviewRow('เทียบ 4×8 · รวมไม้แถบ',number(t.eq4x8+t.stripEq4x8)+' แผ่นเทียบ')+overviewRow('เทียบ 4×8 หนา 2.5 · รวมไม้แถบ',number(t.eq+t.stripEq)+' แผ่นเทียบ');
    }
    if(id==='sold'){
      const load=soldLoadingBreakdown(summary);
      breakdown=overviewSettlement(main)+overviewRow('โหลดแล้ว / เหลือรอโหลด',quantityText(load.loaded)+' / '+quantityText(load.remaining));
      breakdown+=overviewRow('รอโหลด: มีของ / ต้องผลิต',quantityText(load.inStock)+' / '+quantityText(load.toProduce));
      if(!load.reconciled)breakdown+=`<small class="ss-overview-warning">${esc(load.reason)}</small>`;
    }
    if(id==='reserved'&&verified){
      const part=p.reserved;
      breakdown=overviewRow('มีของรองรับ',quantityText(part.inStock?.byUnit))+overviewRow('มูลค่าส่วนมีของจริง',reportMoney(part.inStock));
      breakdown+=overviewRow('ยังต้องผลิตเพิ่ม',quantityText(part.toProduce?.byUnit))+overviewRow('มูลค่าส่วนต้องผลิต',reportMoney(part.toProduce));
      breakdown+=overviewCoverage(part.inStock)+overviewCoverage(part.toProduce);
    }
    if(id==='free')breakdown=overviewRow('สถานะ',verified?'มีของ · ยังไม่ถูกจัดสรร':'Free ที่บันทึกไว้ · รอตรวจจัดสรร')+(main?overviewRow('เทียบ 4×8 หนา 2.5 มม. · เฉพาะแผ่น',display(main.eq2_5)+' แผ่นเทียบ'):'');
    const basis=id==='sold'?'ไม่ใช่ราคาสต๊อก · ไม่ใช่เงินรับจริง'+(main?.byCurrency?.USD>0?' · รวม USD แปลงบาท':'')+(main?.settlement?.valueBasis==='product-line-sale-value'?' · มูลค่าสินค้า / VAT ยังไม่ยืนยัน':''):id==='reserved'&&verified?'รวมส่วนต้องผลิตซึ่งยังไม่ใช่สินค้าคงคลัง · ไม่ใช่ยอดขายจริง':id==='physical'?'รวมของที่จองแล้ว · ไม่รวมของต้องผลิตหรือโหลดออกแล้ว':id==='free'?'ราคาประเมินของพร้อมขาย · ไม่ใช่ยอดขายจริง':note;
    return `<div class="ss-card-overview"><h3>${esc(title)}</h3><div class="ss-overview-quantity"><strong>${display(main?.byUnit?.sheet)}</strong><span>แผ่น</span>${main?.byUnit?.strip?`<small>ไม้แถบ ${number(main.byUnit.strip)} ชิ้น</small>`:''}</div><div class="ss-overview-value"><span>${moneyLabel}</span><b>${money}</b>${coverage}</div><div class="ss-overview-breakdown">${breakdown}</div><small class="ss-overview-basis">${esc(basis)}</small>${!summary&&id!=='physical'?'<small class="ss-overview-warning">ยอดที่บันทึกไว้ · ยังไม่ยืนยันกับยอดขายล่าสุด</small>':''}</div>`;
  }
  function cardShell(id,label,note,b,summary,m,details,attributes=''){
    const open=expandedCards.has(id);
    return `<div class="ss-kpi ss-kpi-${id}" data-stock-card="${id}"${attributes}><div class="ss-card-overview-wrap"${open?' hidden':''}>${renderCardOverview(id,label,note,b,summary,m)}</div>${id==='physical'?'<button type="button" class="ss-card-toggle" data-stock-card-navigate="physical" data-html2canvas-ignore>ดูรายละเอียดสต๊อกจริงจากเมลและราคา</button>':`<button type="button" class="ss-card-toggle" data-stock-card-toggle="${id}" aria-expanded="${open}" aria-controls="ss-card-details-${id}" data-html2canvas-ignore>${open?'ซ่อนรายละเอียด':'ดูรายละเอียด'} · ${esc(label)}</button>`}<div class="ss-card-detail-content" id="ss-card-details-${id}"${open?'':' hidden'}>${details}</div></div>`;
  }
  function setCardView(card,open){
    const button=card.querySelector('[data-stock-card-toggle]'),content=card.querySelector('.ss-card-detail-content'),overview=card.querySelector('.ss-card-overview-wrap');
    if(!content||!overview)return;
    if(button){button.setAttribute('aria-expanded',String(open));button.textContent=button.textContent.replace(/^(ดู|ซ่อน)รายละเอียด/,open?'ซ่อนรายละเอียด':'ดูรายละเอียด');}
    content.hidden=!open;overview.hidden=open;
  }
  function overviewClick(event){
    const link=event.target.closest?.('[data-stock-card-navigate]');
    if(link){
      const card=link.closest('[data-stock-card]'),kind=link.dataset.stockCardNavigate;
      let message='';
      if(kind==='physical'){
        const target=document.getElementById('stock-mail-prices');
        if(target&&!target.closest('[hidden]')){
          for(let p=target;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
          target.setAttribute('tabindex','-1');target.focus({preventScroll:true});
          target.scrollIntoView({block:'start',inline:'nearest',behavior:'auto'});
        }else message='ยังไม่มีตารางสต๊อกจากเมลในมุมมองนี้';
      }else if(kind==='sold'||kind==='reserved'){
        let result=null;link.dispatchEvent(new CustomEvent('aaf-stock-sales-view-request',{bubbles:true,detail:{receive:value=>{result=value;}}}));
        if(!result?.ok)message=result?.message||'หน้าประชุมขายใช้ได้เฉพาะบัญชีที่ยืนยันสิทธิ์ · ไม่ได้เปิดข้อมูลอื่นแทน';
      }
      if(card){let status=card.querySelector('[data-card-nav-status]');if(!status&&message){status=document.createElement('small');status.dataset.cardNavStatus='';status.setAttribute('role','status');status.className='ss-overview-warning';link.after(status);}if(status){status.textContent=message;status.hidden=!message;}}
      return;
    }
    thicknessClick(event);
    const gradeSummary=event.target.closest?.('details.ss-physical-grade-detail > summary');
    if(gradeSummary){
      event.preventDefault();const detail=gradeSummary.parentElement,key=physicalGradeKey(detail);
      detail.open?expandedPhysicalGrades.delete(key):expandedPhysicalGrades.add(key);
      restorePhysicalGrades(root);return;
    }
    const toggle=event.target.closest?.('[data-stock-card-toggle]'),action=event.target.closest?.('[data-stock-overview-action]');
    if(toggle){const id=toggle.dataset.stockCardToggle,open=!expandedCards.has(id);open?expandedCards.add(id):expandedCards.delete(id);setCardView(toggle.closest('[data-stock-card]'),open);}
    if(action){const open=action.dataset.stockOverviewAction==='expand';for(const card of root.querySelectorAll('[data-stock-card]')){open?expandedCards.add(card.dataset.stockCard):expandedCards.delete(card.dataset.stockCard);setCardView(card,open);}}
    if(event.target.closest?.('.ss-overview-download'))download('overview');
  }
  function partitionKpiHTML(summary,m){
    const p=summary.partition,verified=p?.status==='verified',firmOnly=p?.reservationPolicy==='aaf-firm-only-20261003-v1';
    const equivalents=b=>`<dl class="ss-physical-equivalents"><div><dt>เทียบ 4×8 · ความหนาเดิม</dt><dd>${display(b?.eq4x8)} <small>แผ่น</small></dd></div><div><dt>เทียบ 4×8 · หนา 2.5 มม.</dt><dd>${display(b?.eq2_5)} <small>แผ่น</small></dd></div></dl>`;
    const production=(b,group,stockValuation=true)=>{
      const specs=b?.productionSpecs||[];
      const details=specs.length?`<details class="ss-production-details"><summary>ดูรายการต้องผลิต · ${specs.length} สเปก</summary><table><thead><tr><th>หนา (มม.)</th><th>เกรด</th><th>ขนาด (มม.)</th><th>จำนวน</th></tr></thead><tbody>${specs.map(r=>`<tr><td>${esc(thicknessLabel(r.t))}</td><td>${esc(r.grade)}</td><td>${number(r.w)} × ${number(r.l)}</td><td>${number(r.qty)} ${r.unit==='strip'?'ชิ้น':'แผ่น'}</td></tr>`).join('')}</tbody><tfoot><tr><th colspan="3">รวมต้องผลิต</th><td>${quantityText(b.byUnit)}</td></tr></tfoot></table></details>`:'';
      return `<div class="ss-outside-stock"><span>ต้องผลิตเพิ่ม · นอกสต๊อกจริง</span><b>${quantityText(b?.byUnit)}</b>${stockValuation?`<div>${reportMoney(b)}</div>`:''}${details}${stockValuation?priceCoverage(b,group):''}</div>`;
    };
    const definitions=[['physical','สต๊อกจริง · Physical','ทั้งหมดในโรงงาน',summary.physical],['sold','ขายแล้วทั้งหมด','ขายแล้วตามชุดใบขาย · ไม่ขึ้นกับการรับเงิน',summary.sold],['reserved','ยอดจองอื่น · มีของรองรับ',firmOnly?'PI / มีเรือ · ไม่รวมขายแล้ว':'PI / มีเรือ / เจรจา / Forecast · ไม่รวมขายแล้ว',verified?p.reserved.inStock:null],['free','พร้อมขาย · Free','มีในสต๊อก · ยังไม่ถูกจัดสรร',summary.free]];
    const cards=definitions.map(([id,label,note,b])=>{
      const units=(id==='sold'?summary.sold:b)?.byUnit;
      let detail='';
      if(id==='physical'&&verified)detail=`<div class="ss-stock-equation"><b>สต๊อกจริง = ขายแล้วที่มีของ + จองอื่นที่มีของ + Free</b><span>ตรวจยอดตรงกัน · ใช้ราคาสต๊อกที่เซฟชุดเดียวกัน</span><small>ไม่รวมของที่ต้องผลิตเพิ่ม หรือที่โหลดออกแล้ว</small></div>`;
      if(id==='sold')detail=production(verified?p.sold.toProduce:null,'sold-production',false);
      if(id==='reserved'){
        const demand=verified?p.reserved.demand:null;
        detail=production(verified?p.reserved.toProduce:null,'reserved-production')+`<section class="ss-demand-note ss-reserved-demand-total" aria-label="ยอดจองอื่นรวมและมูลค่าราคาสต๊อก"><div class="ss-overview-row"><span>ยอดสั่งจองอื่นทั้งหมด</span><b>${quantityText(demand?.byUnit)}</b></div><div class="ss-kpi-value ss-reserved-demand-money"><span>มูลค่าจองรวม · ใช้ราคาประเมินสต๊อก</span><b>${reportMoney(demand)}</b>${overviewCoverage(demand)}<small>รวมส่วนมีของรองรับ + ส่วนต้องผลิตเพิ่ม${demand?.byUnit?.strip?' · รวมมูลค่าไม้แถบ':''} · ไม่ใช่มูลค่าสต๊อกที่มีอยู่จริงทั้งหมด และไม่ใช่ราคาขายจริง</small></div></section>`;
      }
      const stages=[['pi','เปิด PI แล้ว'],['vessel','มีเรือแล้ว'],['negotiate','เจรจา'],['forecast','Forecast']].filter(([status])=>!firmOnly||!['negotiate','forecast'].includes(status));
      if(verified&&Object.values(p.reserved.byStatus?.unknown?.inStock?.byUnit||{}).some(q=>q>0))stages.push(['unknown','สถานะอื่น / ยังไม่ระบุ']);
      const reservationSplit=`<div class="ss-sold-quantity-split"><small>แยกเฉพาะที่มีของรองรับ</small>${stages.map(([status,title])=>`<div><span>${title}</span><b>${quantityText(verified?p.reserved.byStatus?.[status]?.inStock?.byUnit:null)}</b></div>`).join('')}</div><div class="ss-sold-equivalents">${equivalents(b)}</div>`;
      const split=id==='sold'?`${soldLoadingHTML(summary)}<div class="ss-sold-equivalents">${equivalents(summary.sold)}</div>`:id==='reserved'?reservationSplit:id==='physical'&&m?.total?physicalEquivalentsHTML(m):equivalents(b);
      const value=id==='sold'?'':`<div class="ss-kpi-value"><span>${id==='physical'?'มูลค่าสต๊อกจริงทั้งหมด':'มูลค่าส่วนที่อยู่ในสต๊อกจริง'}</span><b>${reportMoney(b)}</b>${priceCoverage(b,id+'-stock')}</div>`;
      return cardShell(id,label,note,b,summary,m,`<div class="ss-physical-main"><h3>${label}</h3><strong>${display(units?.sheet)}</strong><small>แผ่น · ${note}</small>${units?.strip?`<div class="ss-strip-quantity">ไม้แถบ <b>${number(units.strip)}</b> ชิ้น</div>`:''}${id==='sold'?soldSalesValuesHTML(summary):''}</div>${split}${value}${detail}`);
    }).join('');
    return cards+(!verified?`<p class="ss-partition-error" role="alert">${esc(p?.reason||'รอตรวจข้อมูลจัดสรรจากหัวข้อ 02')} · ยังไม่รวมยอดแยกกลุ่ม</p>`:'');
  }
  // Basic stock has its own authenticated read. A pending sales allocation must
  // not hide these saved quantities or turn them into a fabricated sales report.
  function basicStockKpis(m){
    if(!m?.rows?.length||m.rows.some(r=>!['sheet','strip'].includes(r.unit)))return '';
    const bucket=field=>{
      const b={byUnit:{sheet:0,strip:0},eq4x8:0,eq2_5:0};
      for(const r of m.rows){const qty=r[field];if(typeof qty!=='number'||!Number.isFinite(qty)||qty<0)return null;b.byUnit[r.unit]+=qty;if(r.unit==='sheet'){const area=Number(r.w)*Number(r.l)/standardArea;b.eq4x8+=qty*area;b.eq2_5+=qty*area*Number(r.t)/2.5;}}
      return b;
    };
    const cards=[['physical','สต๊อกจริง · Physical',bucket('qty')],['sold','ขายแล้วทั้งหมด',null],['reserved','ยอดจองที่บันทึกไว้',bucket('committedQty')],['free','Free ที่บันทึกไว้',bucket('freeQty')]];
    return cards.map(([id,label,b])=>cardShell(id,label,'ข้อมูลส่วนกลางที่บันทึกแล้ว',b,null,m,`<div class="ss-physical-main"><h3>${label}</h3><strong>${display(b?.byUnit.sheet)}</strong><small>${b?'แผ่น · ข้อมูลส่วนกลางที่บันทึกแล้ว':'รอชุดยอดขายที่ตรวจตรงกับสต๊อก'}</small>${b?`<div class="ss-strip-quantity">ไม้แถบ <b>${number(b.byUnit.strip)}</b> ชิ้น</div>`:''}</div>${id==='physical'&&m?.total?physicalEquivalentsHTML(m):b?`<dl class="ss-physical-equivalents"><div><dt>เฉพาะแผ่น · เทียบ 4×8</dt><dd>${display(b.eq4x8)} <small>แผ่น</small></dd></div><div><dt>เฉพาะแผ่น · เทียบ 2.5 มม.</dt><dd>${display(b.eq2_5)} <small>แผ่น</small></dd></div></dl>`:''}<div class="ss-kpi-value"><span>${id==='sold'?'มูลค่าการขาย':'มูลค่าสต๊อก'}</span>${id==='physical'?savedPhysicalValueHTML(m):`<b>—</b><small>${id==='sold'?'รอราคาขายจริงและข้อมูลจัดสรร':'รอยืนยันชุดราคาสต๊อก · ไม่ใช้ราคาขายหรือศูนย์แทน'}</small>`}</div>${['reserved','free'].includes(id)?'<small class="ss-demand-note">ยอดตามที่บันทึกไว้ · ยังไม่ยืนยันกับยอดขายล่าสุด ไม่ใช่การตัดสต๊อกรอบใหม่</small>':''}`,` data-basic-stock="${id}"`)).join('');
  }
  function summarySourceText(summary,m){
    if(summary){
      const e=summary.evidence,dated=e?.version===1&&e.stockReportDate===m?.reportDate&&/^\d{4}-\d{2}-\d{2}$/.test(e.salesReportDate||'')&&e.sourceIsLive===false;
      const source=dated?'สต๊อก '+e.stockReportDate+' · '+(e.financialEvidence==='unavailable-plan-only'?'จำนวน/สถานะขายจากชุดที่บันทึก ':'ยอดขาย/รับเงินตามหลักฐาน ')+e.salesReportDate+(e.salesCapturedAt?' (อ่านต้นทาง '+when(e.salesCapturedAt)+')':'')+' · จัดสรรใหม่กับสต๊อกปัจจุบัน · '+(e.needsSalesRefresh?'ยังไม่ได้อ่านยอดขายใหม่จากหน้า 09':'เป็นชุดยอดขายที่บันทึกไว้ ไม่ใช่ข้อมูลสด')+' · '+(e.financialEvidence==='unavailable-plan-only'?'ยังไม่มีราคาขาย/ยอดรับเงินที่ตรงกับชุดนี้ '+number(e.financialMissingLineCount)+' รายการ · ไม่ใช้เงินชุดเก่าหรือ 0 แทน · ':''):'';
      return source+(summary.catalog?.automaticFx?'ราคาสต๊อกที่เซฟแล้ว + เรท ธปท. อัตโนมัติ':'ใช้ราคาและเรทที่เซฟแล้ว')+' · มูลค่าการขายใช้ราคาขายจริง ไม่ใช่ราคาสต๊อก · ยอดเทียบหลักเฉพาะแผ่น · ไม้แถบแสดงแยกและรวมในแถวรวมไม้แถบแล้ว';
    }
    const status=window.AAFSalesPreview?.getReportLoadStatus?.();
    return 'แสดงสต๊อกส่วนกลางตามรายงาน '+reportDay(m?.reportDate)+(m?.savedCatalog?' · ราคาประเมินจากชุดที่บันทึกตามสเปก แยกจากยอดขาย':' · กำลังตรวจชุดราคาที่บันทึก')+' · ยอดขายและมูลค่าการขายยังรอตรวจชุดข้อมูล'+(status?.message?' · '+status.message:'');
  }
  function kpiHTML(summary,m){
    // The authenticated monthly header is authoritative for sales scope.
    // Legacy whole-ledger callbacks remain active for catalog/export services,
    // but must never overwrite it or leak an old month after a failed reload.
    if(window.AAFOrderHeader){
      return window.AAFOrderHeader.render(orderHeader,expandedCards,currentWarehouse(m),orderHeaderError,m?.currentMonthSold,m?.currentAllocation,currentSalesGroups,liveSalesCards);
    }
    if(!summary){const basic=basicStockKpis(m);if(basic)return basic;}
    if(summary?.version>=2)return partitionKpiHTML(summary,m);
    const cards=[
      ['physical','สต๊อกจริง · Physical','สต๊อกหลังโยก','มูลค่าสต๊อกรวม'],
      ['sold','ขายแล้ว','โหลดแล้ว / รับเงินแล้ว · ไม่ซ้ำกัน','มูลค่าขายโดยประมาณ'],
      ['reserved','ยอดจอง','รายการยังไม่โหลด · รวมรับเงินแล้วที่รอโหลด','มูลค่าจอง · ราคาสต๊อกประมาณการ'],
      ['free','พร้อมขาย · Free','คงเหลือหลังหักจองรายสเปก','มูลค่า Free']
    ];
    return cards.map(([id,label,note,moneyLabel])=>{
      const b=summary?.[id],complete=!!b?.coverage?.complete;
      const money=b?(b.valueTHB??((b.coverage?.valuedSpecCount||b.coverage?.knownRowCount)?b.knownValueTHB:null)):null;
      const partial=b&&!complete?' · บางส่วน':'';
      const units=b?.byUnit;
      const split=id==='sold'?`<div class="ss-sold-loading" aria-label="ยอดขายแยกการโหลด"><div><span>โหลดแล้ว</span><b>${quantityText(b?.loaded?.byUnit)}</b></div><div><span>ยังไม่โหลด</span><b>${quantityText(b?.paidUnloaded?.byUnit)}</b></div></div>`:'';
      return cardShell(id,label,note,id==='sold'?null:b,null,m,`<div class="ss-physical-main"><h3>${label}</h3><strong>${display(units?.sheet)}</strong><small>${b?'แผ่น · '+note:'รอข้อมูลหัวข้อ 02'}</small>${units?.strip?`<div class="ss-strip-quantity">ไม้แถบ <b>${number(units.strip)}</b> ชิ้น</div>`:''}</div>${id==='physical'&&m?.total?physicalEquivalentsHTML(m):`<dl class="ss-physical-equivalents"><div><dt>เทียบ 4×8 · ความหนาเดิม</dt><dd>${display(b?.eq4x8)} <small>แผ่น</small></dd></div><div><dt>เทียบ 4×8 · หนา 2.5 มม.</dt><dd>${display(b?.eq2_5)} <small>แผ่น</small></dd></div></dl>`}${split}<div class="ss-kpi-value"><span>${moneyLabel}${partial}</span><b>${money===null?'—':'฿ '+number(money)}</b>${b&&!complete?'<small>มูลค่ายังไม่ครบ · ไม่ตีรายการที่ไม่มีราคาเป็นศูนย์</small>':''}</div>`);
    }).join('');
  }
  function setSalesSummary(summary){
    if(latest)latest={...latest,salesSummary:summary};
    const cards=root?.querySelector('.ss-kpis');if(cards){
      const freeSurface=retainFreeSurface();
      const opened=new Set([...cards.querySelectorAll('[data-stock-gap-group]')].filter(node=>node.open).map(node=>node.dataset.stockGapGroup));
      const receipts=new Set([...cards.querySelectorAll('[data-stock-receipt-details]')].filter(node=>node.open).map(node=>node.dataset.stockReceiptDetails));
      cards.innerHTML=kpiHTML(summary,latest);
      restorePhysicalGrades(cards);
      cards.querySelectorAll('[data-stock-gap-group]').forEach(node=>{node.open=opened.has(node.dataset.stockGapGroup);});
      cards.querySelectorAll('[data-stock-receipt-details]').forEach(node=>{node.open=receipts.has(node.dataset.stockReceiptDetails);});
      restoreFreeSurface(freeSurface);
    }
    paintExchangeRate();
    const status=root?.querySelector('.ss-sales-summary-source');if(status)status.textContent=window.AAFOrderHeader?window.AAFOrderHeader.sourceText(orderHeader,currentWarehouse(latest),undefined,undefined,latest?.currentMonthSold,latest?.currentAllocation,currentSalesGroups):summarySourceText(summary,latest);
    const dailySource=root?.querySelector('.ss-overview-source');if(dailySource)dailySource.textContent=overviewSourceText(latest);
    syncPriceDrafts();
  }
  function setOrderReview(review,readModel){
    orderHeader=null;currentSalesGroups=null;orderHeaderError='รอภาพรวมขายเดือนปัจจุบันที่ตรวจครบ · ไม่แสดงเดือนอื่นแทน';
    const api=window.AAFOrderHeader,month=api?.currentBangkokMonth(),sold=api?.currentMonthSoldView(latest?.currentMonthSold),allocation=api?.currentAllocationView(latest?.currentAllocation,currentWarehouse(latest),latest?.currentMonthSold);
    if(review&&readModel?.kind==='current-month-order-review'&&readModel.status==='verified'&&review.metadata?.month===month&&
      (!review.financial||review.financial.metadata?.month===month)&&sold?.status==='verified-quantities'&&allocation?.status==='verified-allocation'&&
      readModel.source?.page===9&&readModel.source.sourceIsLive===false&&readModel.source.month===month&&readModel.source.checksum===sold.source.checksum&&readModel.source.capturedAt===sold.source.capturedAt&&
      allocation.month===month&&allocation.source?.checksum===sold.source.checksum&&allocation.source.capturedAt===sold.source.capturedAt&&
      readModel.stock?.revision===allocation.stock?.revision&&readModel.stock.reportDate===allocation.stock.reportDate&&readModel.stock.planChecksum===allocation.stock.planChecksum&&readModel.stock.planCapturedAt===allocation.stock.planCapturedAt){
      // Header provenance does not depend on complete financial evidence. The
      // independent current quantity cards never inherit review prices/cash.
      orderHeader={month,monthLabel:sold.monthLabel,sourceCapturedAt:sold.source.capturedAt,sourceChecksum:sold.source.checksum,stockReportDate:readModel.stock.reportDate,stockRevision:readModel.stock.revision,stale:false,fx:null};orderHeaderError='';
    }else if(review&&readModel?.sourceIsLive===false&&review.metadata?.month===month&&(!review.financial||review.financial.metadata?.month===month)&&
      sold?.status==='verified-quantities'&&api?.salesOnlyReviewValid(review,readModel,sold)){
      // Source-only provenance never grants allocation/readiness or reuses cash.
      orderHeader={month,monthLabel:sold.monthLabel,sourceCapturedAt:sold.source.capturedAt,sourceChecksum:sold.source.checksum,salesOnly:true,stale:false,fx:null};orderHeaderError='';
    }
    // Nov5 owner: both upper sales cards mirror the exact Section02 grouping
    // and receipt builders. The original quantity/allocation DTOs above still
    // protect the warehouse identity; they are not reclassified or written.
    if(orderHeader)currentSalesGroups=window.AAFCurrentSalesGroups?.build(review,readModel,sold)||null;
    if(latest)latest={...latest,orderHeader};
    setSalesSummary(latest?.salesSummary||null);
  }
  function setCurrentMonthSold(value,allocationValue){
    if(!latest||!window.AAFOrderHeader)return;
    const currentMonthSold=window.AAFOrderHeader.currentMonthSoldView(value);
    const warehouse=currentWarehouse(latest),currentAllocation=window.AAFOrderHeader.currentAllocationView(allocationValue,warehouse,currentMonthSold);
    const productionLoading=allocationValue?.productionLoading||null;
    if(JSON.stringify(currentMonthSold)===JSON.stringify(latest.currentMonthSold)&&JSON.stringify(currentAllocation)===JSON.stringify(latest.currentAllocation)&&JSON.stringify(productionLoading)===JSON.stringify(latest.productionLoading))return;
    latest={...latest,currentMonthSold,currentAllocation,productionLoading};
    currentSalesGroups=window.AAFCurrentSalesGroups?.view(currentSalesGroups,currentMonthSold)||null;
    // Reuse authenticated polls. Do not rebuild Physical, tables or editors.
    const holder=document.createElement('div');
    holder.innerHTML=window.AAFOrderHeader.render(null,expandedCards,warehouse,'',currentMonthSold,currentAllocation,currentSalesGroups,liveSalesCards);
    const freeSurface=retainFreeSurface();
    for(const id of ['sold','reserved','free']){
      const card=root?.querySelector('.ss-kpis [data-stock-card="'+id+'"]'),replacement=holder.querySelector('[data-stock-card="'+id+'"]');
      if(card&&replacement)card.replaceWith(replacement);
    }
    restorePhysicalGrades(root);
    restoreFreeSurface(freeSurface);
    // Refresh only the drilldown basis warning, without rebuilding Physical
    // or touching any existing note/price editor or disclosure state.
    const freshBasis=holder.querySelector('.ss-physical-free-basis');
    if(freshBasis)root?.querySelectorAll('.ss-physical-free-basis').forEach(node=>{node.textContent=freshBasis.textContent;node.className=freshBasis.className;});
    const source=window.AAFOrderHeader.sourceText(orderHeader,warehouse,undefined,undefined,currentMonthSold,currentAllocation,currentSalesGroups);
    for(const selector of ['.ss-sales-summary-source','.ss-overview-source']){const node=root?.querySelector(selector);if(node)node.textContent=source;}
    repaintReadiness();
    repaintThicknessProductionWarnings();
    repaintProductionResults();
  }
  function invalidateCurrentMonthSold(){
    setCurrentMonthSold(null);
  }
  function setLiveSalesCards(value){
    // Owner iframe emits a read-only canonical projection, never a token or
    // stock/plan payload. Only replace the two sales cards and keep every
    // Physical/Free editor, saved value and open draft DOM node intact.
    const next=value&&typeof value==='object'?JSON.parse(JSON.stringify(value)):null;
    if(JSON.stringify(liveSalesCards)===JSON.stringify(next))return;
    liveSalesCards=next;
    if(!latest||!root||!window.AAFStockLiveSalesCards)return;
    const warehouse=currentWarehouse(latest),holder=document.createElement('div');
    const opened=new Set([...root.querySelectorAll('[data-live-sales-detail]')].filter(node=>node.open).map(node=>node.dataset.liveSalesDetail));
    for(const id of ['sold','reserved']){
      holder.innerHTML=window.AAFStockLiveSalesCards.renderCard(id,liveSalesCards,expandedCards,warehouse);
      const current=root.querySelector('.ss-kpis [data-stock-card="'+id+'"]'),replacement=holder.querySelector('[data-stock-card="'+id+'"]');
      if(current&&replacement)current.replaceWith(replacement);
    }
    root.querySelectorAll('[data-live-sales-detail]').forEach(node=>{node.open=opened.has(node.dataset.liveSalesDetail);});
  }
  function currentWarehouse(m){
    try{return window.AAFOrderHeader?.warehouseProjection(m)||null;}
    catch{return null;}
  }
  function readinessHTML(m){
    // Owner Nov4: retain the readiness model, but hide its standalone panel.
    // Pending quantities still remain explicit in current cards and details.
    const api=window.AAFStockReadiness;
    return api?api.render(api.build(m)):'<section class="ss-readiness"><h3>สต๊อกจริง → จัดสรรจากคลัง → ต้องผลิตเพิ่ม</h3><p role="status">ยังโหลดส่วนตรวจแผนไม่ครบ · ไม่ใช้ยอดเก่าหรือศูนย์แทน</p></section>';
  }
  function repaintReadiness(){
    const slot=root?.querySelector('[data-stock-readiness-slot]');if(!slot)return;
    const open=slot.querySelector('.ss-readiness-scopes')?.open===true;
    slot.innerHTML=readinessHTML(latest);
    if(open){const detail=slot.querySelector('.ss-readiness-scopes');if(detail)detail.open=true;}
  }
  function syncPriceDrafts(){
    if(!root)return;
    const bridge=window.AAFSalesPreview,state=bridge?.getPriceState?.(),saveStatus=bridge?.getSaveStatus?.();
    const blocked=!state||state.readOnly||state.loading||state.loadFailed||state.saving||saveStatus?.blocked;
    const exactKey=key=>{const [t,g,w,l,u]=String(key).split('|');return [Number(t),g,...[Number(w),Number(l)].sort((a,b)=>a-b),u].join('|');};
    root.querySelectorAll('[data-stock-price-row]').forEach(row=>{
      const draft=bridge?.getDraftPrice?.(row.dataset.stockPriceRow),input=row.querySelector('[data-stock-gap-price]'),select=row.querySelector('[data-stock-gap-currency]');
      input.disabled=select.disabled=!!(blocked||!draft);
      if(Array.isArray(state?.invalidKeys))input.setAttribute('aria-invalid',String(state.invalidKeys.some(key=>exactKey(key)===exactKey(row.dataset.stockPriceRow))));
      if(draft&&input!==document.activeElement)input.value=draft.value??'';
      if(draft&&select!==document.activeElement)select.value=draft.currency;
    });
    const invalid=!!state?.invalidKeys?.length||[...root.querySelectorAll('[data-stock-gap-price]')].some(input=>input.validity?.badInput||input.getAttribute('aria-invalid')==='true');
    const saveError=state?.error||saveStatus?.error;
    const status=blocked?(state?.saving?'กำลังเซฟ…':saveError||'รอเชื่อมชุดราคาหัวข้อ 02'):invalid?'ตรวจราคาให้มากกว่า 0 หรือเว้นว่าง':saveError||(state.dirty?'แก้ไขแล้ว · ยังไม่เซฟ':'ใช้ราคาประเมินสต๊อกชุดเดียวกันทุกกล่อง');
    root.querySelectorAll('[data-stock-gap-save]').forEach(button=>{button.disabled=!!(blocked||invalid||!state?.dirty);button.textContent=state?.saving?'กำลังเซฟ…':'เซฟราคาและหมายเหตุทั้งหมด';});
    root.querySelectorAll('[data-stock-gap-status]').forEach(node=>{node.textContent=status;});
  }
  function editGapPrice(event){
    const target=event.target,isPrice=target.matches?.('[data-stock-gap-price]'),isCurrency=target.matches?.('[data-stock-gap-currency]');
    if(!isPrice&&!isCurrency)return;
    if((isPrice&&event.type!=='input')||(isCurrency&&event.type!=='change'))return;
    const row=target.closest('[data-stock-price-row]'),input=row.querySelector('[data-stock-gap-price]'),select=row.querySelector('[data-stock-gap-currency]');
    const bad=input.validity?.badInput;
    const accepted=window.AAFSalesPreview?.setDraftPrice?.(row.dataset.stockPriceRow,bad?'invalid':input.value,select.value)===true;
    input.setAttribute('aria-invalid',String(!accepted));
    syncPriceDrafts();
  }
  async function saveGapPrices(event){
    if(!event.target.closest?.('[data-stock-gap-save]'))return;
    if([...root.querySelectorAll('[data-stock-gap-price]')].some(input=>input.validity?.badInput||input.getAttribute('aria-invalid')==='true')){syncPriceDrafts();return;}
    try{await window.AAFSalesPreview?.savePrices?.();}finally{syncPriceDrafts();}
  }
  root?.addEventListener('input',editGapPrice);root?.addEventListener('change',editGapPrice);root?.addEventListener('click',saveGapPrices);root?.addEventListener('click',overviewClick);
  root?.addEventListener('input',editProductionSetting);root?.addEventListener('change',editProductionSetting);
  function overviewSourceText(m){
    if(window.AAFOrderHeader)return window.AAFOrderHeader.sourceText(orderHeader,currentWarehouse(m),undefined,undefined,m?.currentMonthSold,m?.currentAllocation,currentSalesGroups);
    const e=m?.salesSummary?.evidence,fx=exchangeRateDisplay(m?.salesSummary,m?.headerExchangeRate);
    const sales=e?.salesReportDate?'ขายอ้างอิง '+e.salesReportDate+(e.needsSalesRefresh?' · ยังไม่ได้อ่านยอดขายใหม่':' · ชุดข้อมูลที่บันทึกไว้'):'ยังไม่ยืนยันวันที่ชุดยอดขาย';
    return 'สต๊อก '+(m?.reportDate||'รอยืนยัน')+' · '+sales+(fx.rate!==null?' · USD/THB '+number(fx.rate,4)+' ('+fx.status+')':' · ยังไม่ยืนยันเรท USD')+' · ใช้ภายในบริษัท';
  }
  function dailyOverviewHTML(m){
    return `<section class="ss-daily-overview" aria-label="ภาพรวมรายวัน 4 กล่อง"><header class="ss-overview-header"><div class="ss-overview-actions" data-html2canvas-ignore><button type="button" data-stock-overview-action="collapse">ย่อทั้ง 4 กล่อง</button><button type="button" data-stock-overview-action="expand">ดูรายละเอียดทั้งหมด</button><button type="button" class="ss-overview-download" ${exporting?'disabled':''}>ดาวน์โหลดภาพ 4 กล่อง</button></div></header><p class="ss-overview-source" hidden>${esc(overviewSourceText(m))}</p><div class="ss-kpis">${kpiHTML(m.salesSummary,m)}</div><p class="ss-overview-footer">สต๊อกและ Free ใช้ราคาสต๊อก · กลุ่มขาย/เจรจาใช้หลักฐานเงินหน้า 09 · ห้ามบวกทั้ง 4 กล่องเข้าด้วยกันเพราะมีส่วนซ้อนกัน</p></section>`;
  }
  function html(m,thicknessOpen=expandedThickness,productionOpen=expandedThicknessProduction,productionContext={}){
    const t=m.total,overrides=m.rows.filter(r=>r.physicalAt||r.freeAt).length,followed=m.rows.filter(r=>String(r.followup).trim()).length;
    const displayedFx=exchangeRateDisplay(window.AAFOrderHeader?null:m.salesSummary,m.headerExchangeRate);
    let index=0;
    return `<article class="ss-sheet">
      <header class="ss-hero"><div><div class="ss-eyebrow">AAF / STOCK & SALES FOLLOW-UP</div><h2>รายงานสต๊อกและติดตามการขาย</h2><p>อ้างอิงรายงานเมล ${esc(reportDay(m.reportDate))}</p></div><div class="ss-hero-meta"><div class="ss-stamp">ข้อมูลที่บันทึกแล้ว<br><b>ครบ ${number(m.rows.length)} สเปก</b><br>ทุกเกรด · ทุกขนาด</div><div class="ss-exchange"><span>อัตราแลกเปลี่ยน USD → บาท</span><b>${displayedFx.rate===null?'—':number(displayedFx.rate,4)}</b><small>${esc(displayedFx.status)}</small></div></div></header>
      <div class="ss-content"><div class="ss-context"><span>ข้อมูลส่วนกลางล่าสุด <b>${esc(when(m.updatedAt))}</b></span><span hidden data-internal-metadata>เวลาไทย (UTC+7) · ภาพรวมทั้งชุด ไม่ใช้ตัวกรองในหน้าสต๊อก</span></div>
      <p class="ss-sales-summary-source" role="status" hidden>${esc(window.AAFOrderHeader?overviewSourceText(m):summarySourceText(m.salesSummary,m))}</p>
      ${dailyOverviewHTML(m)}
      <div data-stock-readiness-slot hidden>${readinessHTML(m)}</div>
      <div class="ss-section-title"><span>01</span><h3>ภาพรวมแยกเกรดและความหนา · ทั้งคลัง</h3></div>
      ${window.AAFOrderHeader?.renderWarehouseBasis?.(currentWarehouse(m))||'<section class="ss-data-basis" data-saved-reservations-basis><strong>จองค้างทุกเดือน · บัญชีที่บันทึก</strong><span>แยกจากยอดขายเดือนนี้ · รอยืนยันวันที่ฐานจอง</span></section>'}
      <p class="ss-help ss-reservation-help"><strong>จำนวนจองตามแผนทั้งคลังเดิม ไม่ใช่จองเฉพาะเดือนหรือคิวใหม่หัวข้อ02</strong><br>จองรวม = จองมีของ + จองต้องผลิตเพิ่ม · Physical − จองมีของ = Free · แยกคำนวณรายสเปกก่อนรวม ไม่เอาของคนละสเปกหักกัน${m.rows.some(r=>r.freeReconciliationException)?'<br><strong class="ss-manual">มีค่า Free ที่บันทึกไว้ต่างจากสูตรในบางสเปก · คงค่าที่บันทึกไว้ ไม่ล้างค่าปรับเอง</strong>':''}</p>
      <div class="ss-groups">${groupTable('แยกตามเกรด',m.grades,'เกรด',t)}${groupTable('แยกตามความหนา',m.thickness,'หนา (mm)',t,{grades:m.thicknessGrades,expanded:thicknessOpen,productionExpanded:productionOpen,model:m})}</div>
      ${agingPanel(m)}
      ${allProductionHTML(m,productionContext)}
      <section class="ss-sales-block" data-html2canvas-ignore><div class="ss-section-title"><span>02</span><h3>ภาพรวมรายการขาย · เลือกเดือน</h3></div><div id="stock-order-review-slot"></div></section>
      <section class="ss-legacy-sales-services" hidden aria-hidden="true"><div id="stock-sales-preview-slot"></div></section>
      <section class="ss-legacy-detail" hidden aria-hidden="true">
      <div class="ss-section-title"><span>03</span><h3>รายละเอียดครบทุกสเปก</h3><small>ปรับเอง ${number(overrides)} สเปก · มีติดตาม ${number(followed)} สเปก</small></div>
      <p class="ss-help">เรียงความหนา → กว้าง → ยาว → เกรด • แสดง SKU, อายุสินค้า, ข้อความติดตาม และหมายเหตุครบ ไม่ตัดข้อความ</p>
      ${m.thickness.map(([thick,totals])=>`<section class="ss-detail-group"><div class="ss-band"><h4>ความหนา ${esc(thick)} mm</h4><span>${totals.count} สเปก · Physical ${stockQuantityText(totals,'qty')} · Free ${stockQuantityText(totals,'freeQty')}</span></div><table class="ss-detail"><caption class="ss-sr">รายละเอียดความหนา ${esc(thick)} mm</caption><colgroup><col style="width:4%"><col style="width:18%"><col style="width:6%"><col style="width:11%"><col style="width:9%"><col style="width:11%"><col style="width:10%"><col style="width:10%"><col style="width:11%"><col style="width:10%"></colgroup><thead><tr><th>#</th><th>กว้าง × ยาว × หนา<br><small>หน่วย mm</small></th><th>เกรด</th><th class="ss-num">Physical</th><th class="ss-num">ยอดจอง</th><th class="ss-num">Free</th><th class="ss-num">เทียบ 2.5</th><th class="ss-num">ราคา/หน่วย</th><th class="ss-num">มูลค่า (฿)</th><th class="ss-num">Free (฿)</th></tr></thead><tbody>${m.rows.filter(r=>String(Number(r.t))===thick).map(r=>`<tr class="ss-stock-row" data-stock-row-key="${esc(r.key)}"><td>${++index}</td><th>${number(r.w,3)} × ${number(r.l,3)} × ${number(r.t,3)}</th><td><b class="ss-grade">${esc(r.grade)}</b></td>${cell(r.qty)}${cell(r.committedQty)}<td class="ss-num ss-free">${number(r.freeQty)}</td>${cell(r.eq)}${stockPriceCells(r)}</tr><tr class="ss-description"><td colspan="10"><div><b>SKU</b> ${esc(r.sku||'—')} <span>· ${esc(r.desc)} · ${esc(r.size)}</span></div><div>${provenance(r)}</div>${r.physicalAt||r.freeAt?`<div class="ss-manual">${r.physicalAt?'ปรับ Physical '+esc(when(r.physicalAt)):''}${r.physicalAt&&r.freeAt?' · ':''}${r.freeAt?'ปรับ Free '+esc(when(r.freeAt)):''}</div>`:''}<div class="ss-memos">${memo(r,'followup','การติดตามยอดขาย')}${memo(r,'note','หมายเหตุ / แนวทางจัดการสต๊อก')}</div></td></tr>`).join('')}</tbody></table></section>`).join('')}
      <div class="ss-grand"><b>รวมครบ ${number(t.count)} สเปก</b><span>Physical <strong>${stockQuantityText(t,'qty')}</strong></span><span>ยอดจอง <strong>${stockQuantityText(t,'committedQty')}</strong></span><span>Free <strong>${stockQuantityText(t,'freeQty')}</strong></span></div>
      </section>
      <footer class="ss-footer"><div><b>จบรายงาน · แสดงครบ ${number(t.count)} / ${number(t.count)} สเปก</b><br>แหล่งข้อมูล: Stock AAF ส่วนกลาง${m.sourceRowCount?' · ต้นฉบับ '+number(m.sourceRowCount)+' แถว':''}</div><div>สร้างมุมมอง ${esc(when(m.renderedAt))}<br>ข้อมูลบันทึกล่าสุด ${esc(when(m.updatedAt))}<br>รายงานสำหรับใช้ภายในบริษัท</div></footer>
      </div></article>`;
  }

  const style=document.createElement('style');style.textContent=`
    [data-aaf-stock-summary] .ss-data-basis{margin:18px 0 12px;padding:14px 18px;border:1px solid #b8d0c8;border-radius:16px;background:rgba(247,252,250,.88);color:#24483f;font-size:14px;line-height:1.6}
    [data-aaf-stock-summary] .ss-data-basis-heading{display:flex;align-items:baseline;justify-content:space-between;gap:8px 20px;flex-wrap:wrap}
    [data-aaf-stock-summary] .ss-data-basis-heading strong{font-size:16px}
    [data-aaf-stock-summary] .ss-data-basis small,[data-aaf-stock-summary] .ss-card-data-basis{display:block;font-size:13px;color:#46645c;line-height:1.6}
    [data-aaf-stock-summary] .ss-data-basis-detail{margin-top:7px;max-width:760px}
    [data-aaf-stock-summary] .ss-data-basis-detail summary{cursor:pointer;font-weight:600}
    [data-aaf-stock-summary] .ss-data-basis-warning{margin:5px 0;color:#914000;font-weight:600}
    [data-aaf-stock-summary] .ss-physical-item-value>small{display:block;line-height:1.5;margin-top:4px;font-weight:500}
    [data-aaf-stock-summary] .ss-all-production{margin:24px 0;padding:24px;border:1px solid #e5d4b8;border-radius:22px;background:rgba(255,250,239,.96);box-shadow:0 9px 30px #193a3115;color:#294335;break-inside:auto}
    [data-aaf-stock-summary] .ss-all-production-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
    [data-aaf-stock-summary] .ss-all-production-heading span{font-size:11px;font-weight:700;letter-spacing:.07em;color:#927040}
    [data-aaf-stock-summary] .ss-all-production-heading h3{font-size:23px;margin:3px 0;font-weight:700}
    [data-aaf-stock-summary] .ss-all-production-heading small,[data-aaf-stock-summary] .ss-all-production-basis,[data-aaf-stock-summary] .ss-all-production-note{font-size:11px;color:#68745e;margin:7px 0;line-height:1.6}
    [data-aaf-stock-summary] .ss-all-production-totals{display:grid;grid-template-columns:1fr 1fr .6fr;gap:12px;margin:18px 0}
    [data-aaf-stock-summary] .ss-all-production-stat,[data-aaf-stock-summary] .ss-all-production-count{padding:18px;border:1px solid #e9d1a9;border-radius:16px;background:#fff4dc;display:flex;flex-direction:column;gap:7px}
    [data-aaf-stock-summary] .ss-all-production-stat>span{font-size:13px;font-weight:600;color:#805621}
    [data-aaf-stock-summary] .ss-all-production-totals strong{font-size:34px;line-height:1.3;font-weight:800;color:#865117;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
    [data-aaf-stock-summary] .ss-all-production-totals strong small{font-size:13px;font-weight:500;margin-left:8px}
    [data-aaf-stock-summary] .ss-all-production-count{background:#f0f3e9;border-color:#d4dfc8;justify-content:center}
    [data-aaf-stock-summary] .ss-all-production-count strong{color:#38513a;font-size:28px}
    [data-aaf-stock-summary] .ss-all-production-count>span{font-size:12px;color:#61705c}
    [data-aaf-stock-summary] .ss-all-production-warning{font-size:11px;line-height:1.6;color:#856030;border-left:3px solid #d7b36f;padding:5px 10px;margin:12px 0}
    [data-aaf-stock-summary] .ss-all-production-thicknesses{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}
    [data-aaf-stock-summary] .ss-all-production-thickness{display:flex;gap:8px;padding:7px 11px;border:1px solid #dce1ce;border-radius:9px;background:#fcfdf7;font-size:12px;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-all-production-thickness span{color:#89571d}
    [data-aaf-stock-summary] .ss-all-production-scroll{overflow-x:auto;border:1px solid #e5d9c1;border-radius:12px;background:#fffef9;margin-top:16px}
    [data-aaf-stock-summary] .ss-all-production table{width:100%;min-width:650px;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-all-production caption{text-align:left;padding:12px 14px;font-weight:700;font-size:13px;color:#58674c}
    [data-aaf-stock-summary] .ss-all-production th,[data-aaf-stock-summary] .ss-all-production td{padding:11px 13px;text-align:left;border-bottom:1px solid #e7e6d9;white-space:nowrap}
    [data-aaf-stock-summary] .ss-all-production .ss-num{text-align:right}
    [data-aaf-stock-summary] .ss-all-production thead{background:#f0f3e7;color:#536244}
    [data-aaf-stock-summary] .ss-all-production .ss-all-production-need{background:#fff4df;color:#8d5418;font-weight:700}
    [data-aaf-stock-summary] .ss-all-production tfoot{background:#eaf0e2;font-weight:700;color:#425434;border-top:2px solid #c4d0b5}
    [data-aaf-stock-summary] .ss-all-production-empty{background:#eaf4e7;color:#345a3b;padding:14px;border-radius:12px}
    [data-aaf-stock-summary] .ss-production-settings{display:grid;grid-template-columns:repeat(4,minmax(95px,1fr));gap:8px;max-width:620px;margin-left:auto}
    [data-aaf-stock-summary] .ss-production-settings label{display:flex;flex-direction:column;gap:5px;font-size:11px;color:#52634b;font-weight:600;min-width:0}
    [data-aaf-stock-summary] .ss-production-settings input{width:100%;max-width:145px;box-sizing:border-box;background:#ffffffdd;border:1px solid #bdcbb3;border-radius:9px;padding:9px 10px;font-family:inherit;font-size:16px;font-weight:700;color:#254c3b;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-production-settings input:focus-visible{outline:2px solid #27745e;outline-offset:2px}
    [data-aaf-stock-summary] .ss-production-settings input[aria-invalid=true]{border-color:#b14327;background:#fff2e9}
    [data-aaf-stock-summary] .ss-production-settings small{font-size:9px;color:#74806b;font-weight:400}
    [data-aaf-stock-summary] .ss-production-exclusion{padding:9px 12px;border-radius:9px;background:#f2eee5;color:#74634b;font-size:11px;line-height:1.6}
    [data-aaf-stock-summary] .ss-production-date-source{font-size:11px;color:#65755f;line-height:1.6;margin:7px 0}
    [data-aaf-stock-summary] .ss-production-date{min-width:155px;white-space:normal!important;font-size:11px;color:#375743}
    [data-aaf-stock-summary] .ss-production-date small,[data-aaf-stock-summary] .ss-production-cost-table th small,[data-aaf-stock-summary] .ss-production-cost-table td small{display:block;font-size:10px;font-weight:400;color:#7c816f;line-height:1.5;margin-top:3px}
    [data-aaf-stock-summary] .ss-production-overdue{color:#b04830}
    [data-aaf-stock-summary] .ss-production-date-pending{color:#9b6f27;font-size:11px}
    [data-aaf-stock-summary] .ss-production-date-check{margin:12px 0 16px;padding:14px;border:1px solid #ddc6a4;border-radius:12px;background:#fff8ed;color:#654923}
    [data-aaf-stock-summary] .ss-production-date-check h4{margin:0 0 6px;font-size:14px;color:#6d451b}
    [data-aaf-stock-summary] .ss-production-date-check>p{margin:5px 0 10px;font-size:11px;line-height:1.7}
    [data-aaf-stock-summary] .ss-production-orders-scroll{max-width:100%;overflow-x:auto;scrollbar-gutter:stable;border:1px solid #e3d6c1;border-radius:9px;background:#fffdf8}
    [data-aaf-stock-summary] .ss-production-orders{width:100%;min-width:690px;border-collapse:collapse;font-size:11px}
    [data-aaf-stock-summary] .ss-production-orders th,[data-aaf-stock-summary] .ss-production-orders td{padding:9px 10px;text-align:left;vertical-align:top;white-space:normal;border-bottom:1px solid #e9dfce;max-width:250px;overflow-wrap:anywhere}
    [data-aaf-stock-summary] .ss-production-orders thead{background:#f4ead7;color:#654923}
    [data-aaf-stock-summary] .ss-production-orders .ss-num{text-align:right;white-space:nowrap}
    [data-aaf-stock-summary] .ss-production-orders small{display:block;font-size:10px;font-weight:400;margin-top:4px;color:#765f3b;line-height:1.5;white-space:pre-wrap}
    [data-aaf-stock-summary] .ss-production-dates .ss-production-orders-scroll{max-width:460px;margin-top:8px}
    [data-aaf-stock-summary] .ss-all-production-thickness{display:grid;grid-template-columns:auto auto;align-items:baseline;gap:3px 10px;min-width:150px}
    [data-aaf-stock-summary] .ss-all-production-thickness>strong,[data-aaf-stock-summary] .ss-all-production-thickness>small{grid-column:1/-1;font-size:10px}
    [data-aaf-stock-summary] .ss-production-dates{grid-column:1/-1;margin-top:4px;font-size:10px;line-height:1.7}
    [data-aaf-stock-summary] .ss-production-dates summary{cursor:pointer;color:#526b48}
    [data-aaf-stock-summary] .ss-production-dates ul{list-style:none;margin:5px 0;padding:0}
    [data-aaf-stock-summary] .ss-production-dates li{display:flex;justify-content:space-between;gap:12px;border-top:1px dotted #d8ddcc;padding:3px 0}
    [data-aaf-stock-summary] .ss-production-dates p,[data-aaf-stock-summary] .ss-production-dates small{font-size:9px;margin:4px 0;color:#8c7044}
    [data-aaf-stock-summary] .ss-production-cost-table{min-width:1120px!important}
    [data-aaf-stock-summary] .ss-production-cost-table th,[data-aaf-stock-summary] .ss-production-cost-table td{padding:11px 10px;font-size:11px}
    [data-aaf-stock-summary] .ss-production-cash{display:grid;grid-template-columns:1fr 1fr 1.2fr;gap:10px;margin:16px 0 8px}
    [data-aaf-stock-summary] .ss-production-cash>div{display:flex;flex-direction:column;gap:6px;padding:18px 16px;border:1px solid #d4ddc5;border-radius:14px;background:#f3f6e9}
    [data-aaf-stock-summary] .ss-production-cash span{font-size:12px;color:#53694b}
    [data-aaf-stock-summary] .ss-production-cash strong{font-size:25px;line-height:1.4;color:#2f5740;font-weight:800;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-production-cash small{font-size:10px;color:#758368;line-height:1.5}
    [data-aaf-stock-summary] .ss-production-cash .ss-production-cash-total{background:#294f3f;border-color:#294f3f}
    [data-aaf-stock-summary] .ss-production-cash-total span,[data-aaf-stock-summary] .ss-production-cash-total small{color:#d0ddc9}
    [data-aaf-stock-summary] .ss-production-cash-total strong{color:#fff9d7}
    [data-aaf-stock-summary] .ss-production-formula{font-size:10px;line-height:1.8;color:#6c785e;margin-top:9px}
    [data-aaf-stock-summary] .ss-production-formula summary{cursor:pointer;font-weight:600}
    @media(max-width:650px){[data-aaf-stock-summary] .ss-all-production{padding:16px}[data-aaf-stock-summary] .ss-all-production-heading h3{font-size:20px}[data-aaf-stock-summary] .ss-all-production-totals{grid-template-columns:1fr 1fr}[data-aaf-stock-summary] .ss-all-production-count{grid-column:1/-1;flex-direction:row;justify-content:space-between;align-items:center;padding:10px 16px}[data-aaf-stock-summary] .ss-all-production-totals strong{font-size:27px}[data-aaf-stock-summary] .ss-all-production-stat{padding:13px}[data-aaf-stock-summary] .ss-all-production-totals strong small{display:block;margin:2px 0 0}}
    @media(max-width:850px){[data-aaf-stock-summary] .ss-production-settings{max-width:none;width:100%;margin-left:0}[data-aaf-stock-summary] .ss-production-settings input{max-width:none}[data-aaf-stock-summary] .ss-production-cash{grid-template-columns:1fr 1fr}[data-aaf-stock-summary] .ss-production-cash-total{grid-column:1/-1}}
    @media(max-width:450px){[data-aaf-stock-summary] .ss-production-settings{grid-template-columns:1fr 1fr}[data-aaf-stock-summary] .ss-production-cash{grid-template-columns:1fr}[data-aaf-stock-summary] .ss-production-cash-total{grid-column:auto}}
    @media print{[data-aaf-stock-summary] .ss-all-production{background:#fff;box-shadow:none}[data-aaf-stock-summary] .ss-all-production-scroll{overflow:visible}[data-aaf-stock-summary] .ss-all-production table{min-width:0!important}[data-aaf-stock-summary] .ss-all-production tr{break-inside:avoid}}
    [data-aaf-stock-summary] .ss-readiness{margin:22px 0;border:1px solid #cddde7;border-radius:16px;background:#f7fafc;overflow:hidden}
    [data-aaf-stock-summary] .ss-readiness-inner{padding:22px}
    [data-aaf-stock-summary] .ss-readiness-heading span{font-size:12px;letter-spacing:.06em;color:#48718a;font-weight:700}
    [data-aaf-stock-summary] .ss-readiness-heading h3{margin:3px 0 10px;font-size:22px;color:#183c52}
    [data-aaf-stock-summary] .ss-readiness-source{font-size:12px;color:#536a7c;margin:0 0 18px}
    [data-aaf-stock-summary] .ss-readiness-flow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
    [data-aaf-stock-summary] .ss-readiness-step{padding:16px;background:white;border:1px solid #dce5ec;border-radius:12px}
    [data-aaf-stock-summary] .ss-readiness-step h4{margin:0 0 10px;font-size:14px;color:#214c67}
    [data-aaf-stock-summary] .ss-readiness-quantity{display:flex;flex-direction:column;gap:4px}
    [data-aaf-stock-summary] .ss-readiness-quantity b{font-size:25px;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-readiness-step p{margin:10px 0 0;font-size:12px;color:#556b7b}
    [data-aaf-stock-summary] .ss-readiness-free{border-color:#9ecfbe;background:#f1faf6}
    [data-aaf-stock-summary] .ss-readiness-production{margin-top:12px}
    [data-aaf-stock-summary] .ss-readiness-need{background:#fff5e9;border-color:#e1ba85}
    [data-aaf-stock-summary] .ss-readiness-need .ss-readiness-quantity{flex-direction:row;flex-wrap:wrap;gap:24px;color:#854b13}
    [data-aaf-stock-summary] .ss-readiness-equation,[data-aaf-stock-summary] .ss-readiness-saved{margin:12px 0;font-size:13px}
    [data-aaf-stock-summary] .ss-readiness-scopes{background:#fff;border:1px solid #dce5ec;padding:12px;border-radius:10px;margin:16px 0}
    [data-aaf-stock-summary] .ss-readiness-scopes summary{cursor:pointer;font-weight:600}
    [data-aaf-stock-summary] .ss-readiness-table-wrap{overflow-x:auto;margin:14px 0}
    [data-aaf-stock-summary] .ss-readiness-table{width:100%;border-collapse:collapse;background:#fff;font-size:13px;min-width:650px}
    [data-aaf-stock-summary] .ss-readiness-table caption{text-align:left;font-weight:700;padding:0 0 10px;color:#854b13}
    [data-aaf-stock-summary] .ss-readiness-table th,[data-aaf-stock-summary] .ss-readiness-table td{padding:10px;border:1px solid #dce5ec;text-align:right;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-readiness-table thead th{background:#eaf1f6;font-size:12px;color:#38576b}
    [data-aaf-stock-summary] .ss-readiness-table th:first-child,[data-aaf-stock-summary] .ss-readiness-table td:nth-child(2),[data-aaf-stock-summary] .ss-readiness-table td:nth-child(3),[data-aaf-stock-summary] .ss-readiness-table td:nth-child(4){text-align:left}
    [data-aaf-stock-summary] .ss-readiness-table .ss-readiness-shortage{font-weight:700;color:#854b13;background:#fff5e9}
    [data-aaf-stock-summary] .ss-readiness-pending{background:#fff3d9;color:#755016;padding:14px;border-radius:10px}
    [data-aaf-stock-summary] .ss-readiness-complete{background:#e8f7ed;padding:14px;color:#256b49}
    @media(max-width:650px){[data-aaf-stock-summary] .ss-readiness-flow{grid-template-columns:1fr}[data-aaf-stock-summary] .ss-readiness-inner{padding:14px}[data-aaf-stock-summary] .ss-readiness-heading h3{font-size:19px}}
    [data-aaf-stock-summary]{font-family:'Prompt',sans-serif;color:#172b42;padding-bottom:40px;min-width:0;font-size:14px;line-height:1.55}
    [data-aaf-stock-summary] *{box-sizing:border-box}
    [data-aaf-stock-summary] .ss-legacy-sales-services,[data-aaf-stock-summary] .ss-legacy-detail{display:none!important}
    [data-aaf-stock-summary] .ss-tools{display:flex;justify-content:space-between;align-items:center;gap:16px;margin:0 0 16px;flex-wrap:wrap}
    [data-aaf-stock-summary] .ss-tools h2{font-size:23px;font-weight:700;margin:0}
    [data-aaf-stock-summary] .ss-tools p{margin:4px 0;color:#52657a}
    [data-aaf-stock-summary] button{border:0;border-radius:10px;background:#0d7669;color:white;padding:12px 18px;cursor:pointer;font:600 14px 'Prompt',sans-serif}
    [data-aaf-stock-summary] button:disabled{opacity:.5;cursor:wait}
    [data-aaf-stock-summary] .ss-status{margin:8px 0;color:#52657a;white-space:pre-wrap}
    [data-aaf-stock-summary] .ss-error{color:#a52728;background:#fff0ef;padding:12px;border-radius:8px}
    [data-aaf-stock-summary] .ss-sheet{background:#fff;border:1px solid #ccd8e2;border-radius:16px;overflow:hidden;box-shadow:0 8px 30px #14283c0a}
    [data-aaf-stock-summary] .ss-hero{padding:32px;background:#142c42;color:white;display:flex;justify-content:space-between;gap:20px;align-items:center;border-bottom:6px solid #25ac98}
    [data-aaf-stock-summary] .ss-eyebrow{font-size:12px;letter-spacing:2px;color:#8ed8cd;font-weight:600}
    [data-aaf-stock-summary] .ss-hero h2{font-size:30px;line-height:1.35;font-weight:700;margin:10px 0}
    [data-aaf-stock-summary] .ss-hero p{margin:0;color:#d4e4ef;font-size:17px}
    [data-aaf-stock-summary] .ss-stamp{border:1px solid #60798d;border-radius:10px;padding:14px 20px;color:#cee1ef;font-size:13px;text-align:right;flex-shrink:0}
    [data-aaf-stock-summary] .ss-stamp b{font-size:21px;color:white}
    [data-aaf-stock-summary] .ss-hero-meta{display:flex;gap:12px;align-items:stretch;flex-shrink:0;flex-wrap:wrap;max-width:100%}
    [data-aaf-stock-summary] .ss-exchange{border:1px solid #60798d;border-radius:10px;padding:14px 18px;text-align:right;color:#cee1ef;display:flex;flex-direction:column;justify-content:center;font-size:12px}
    [data-aaf-stock-summary] .ss-exchange b{font-size:24px;color:white;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-exchange small{font-size:11px;max-width:230px;line-height:1.5}
    [data-aaf-stock-summary] .ss-content{padding:24px 28px}
    [data-aaf-stock-summary] .ss-context{display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;font-size:12px;color:#52657a;margin-bottom:20px}
    [data-aaf-stock-summary] .ss-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
    [data-aaf-stock-summary] .ss-kpi{border:1px solid #cbd8e3;background:#f4f7fa;border-radius:12px;padding:18px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px 18px;align-items:center}
    [data-aaf-stock-summary] .ss-kpi h3{font-size:14px;font-weight:600;margin:0}
    [data-aaf-stock-summary] .ss-kpi strong{display:block;font-size:32px;font-weight:700;letter-spacing:-1px;line-height:1.4;margin:6px 0;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-kpi small{color:#52657a;font-size:11px}
    [data-aaf-stock-summary] .ss-kpi-physical{background:#f0f6fb;border-color:#b9cddd}
    [data-aaf-stock-summary] .ss-physical-equivalents{margin:0;padding-left:18px;border-left:1px solid #c3d5e3;display:grid;gap:10px}
    [data-aaf-stock-summary] .ss-physical-equivalents dt{font-size:11px;color:#52657a;line-height:1.5}
    [data-aaf-stock-summary] .ss-physical-equivalents dd{margin:2px 0 0;font-size:21px;font-weight:700;line-height:1.35;color:#172b42;font-variant-numeric:tabular-nums;white-space:nowrap}
    [data-aaf-stock-summary] .ss-physical-equivalents dd small{font-weight:400}
    [data-aaf-stock-summary] .ss-strip-equivalent{display:block;font-size:10px;font-weight:400;line-height:1.5;white-space:normal}
    [data-aaf-stock-summary] .ss-physical-with-strips .ss-strip-equivalent{font-size:11px;margin-top:4px;color:#52657a}
    [data-aaf-stock-summary] .ss-combined-equivalent{display:block;margin-top:6px;padding-top:6px;border-top:1px solid #c3d5e3;font-size:11px;line-height:1.6;font-weight:400;white-space:normal;color:#234c7b}
    [data-aaf-stock-summary] .ss-combined-equivalent b{font-size:16px;font-weight:700;white-space:nowrap}
    [data-aaf-stock-summary] .ss-kpi-value{grid-column:1/-1;border-top:1px solid #cbd8e3;padding-top:10px;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;font-size:12px;color:#52657a}
    [data-aaf-stock-summary] .ss-kpi-value b{font-size:20px;color:#172b42;margin-left:auto;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-kpi-value small{flex-basis:100%;font-size:10px}
    [data-aaf-stock-summary] .ss-stock-equation,[data-aaf-stock-summary] .ss-outside-stock,[data-aaf-stock-summary] .ss-commercial,[data-aaf-stock-summary] .ss-demand-note{grid-column:1/-1;font-size:12px;line-height:1.6}
    [data-aaf-stock-summary] .ss-reserved-demand-total{padding:12px;border:1px solid #e5d5ad;border-radius:10px;background:#fffdf7}
    [data-aaf-stock-summary] .ss-reserved-demand-money{margin-top:8px}
    [data-aaf-stock-summary] .ss-stock-equation{display:grid;gap:5px;border:1px solid #b9cddd;border-radius:9px;background:#fff;padding:12px}
    [data-aaf-stock-summary] .ss-stock-equation span{color:#176b53}
    [data-aaf-stock-summary] .ss-outside-stock{display:grid;grid-template-columns:1fr auto;gap:3px 10px;border:1px solid #edc8c5;border-radius:9px;padding:10px 12px;background:#fff6f4;color:#9e3b33}
    [data-aaf-stock-summary] .ss-outside-stock>div,[data-aaf-stock-summary] .ss-outside-stock>small,[data-aaf-stock-summary] .ss-outside-stock>details{grid-column:1/-1}
    [data-aaf-stock-summary] .ss-commercial{border-top:1px solid #d3e2f4;padding-top:8px;color:#52657a}
    [data-aaf-stock-summary] .ss-commercial div{display:flex;justify-content:space-between;gap:10px}
    [data-aaf-stock-summary] .ss-sales-total{grid-column:1/-1;display:flex;flex-wrap:wrap;justify-content:space-between;gap:3px 10px;font-size:12px;color:#172b42;border-top:1px solid #cbd8e3;padding-top:8px}
    [data-aaf-stock-summary] .ss-sales-total small{flex-basis:100%;font-size:10px}
    [data-aaf-stock-summary] .ss-sold-quantity-split{display:grid;gap:8px;border-left:1px solid #c3d5e3;padding-left:14px;font-size:11px}
    [data-aaf-stock-summary] .ss-sold-quantity-split div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:3px 8px}
    [data-aaf-stock-summary] .ss-sold-quantity-split b{font-size:14px}
    [data-aaf-stock-summary] .ss-sold-loading-breakdown{align-self:start;gap:12px}
    [data-aaf-stock-summary] .ss-loaded-total{color:#176b53}
    [data-aaf-stock-summary] .ss-awaiting-load{min-width:0;border-top:1px solid #bdd2ef;padding-top:10px}
    [data-aaf-stock-summary] .ss-awaiting-total{font-weight:700;align-items:baseline}
    [data-aaf-stock-summary] .ss-awaiting-total b{font-size:17px}
    [data-aaf-stock-summary] .ss-awaiting-load>small{display:block;margin-top:4px;font-size:10px}
    [data-aaf-stock-summary] .ss-sold-quantity-split .ss-awaiting-subsets{display:grid;justify-content:stretch;gap:8px;margin-top:10px;padding:8px 0 4px 10px;border-left:3px solid #aac4e5}
    [data-aaf-stock-summary] .ss-awaiting-subsets>small{font-size:10px}
    [data-aaf-stock-summary] .ss-awaiting-load .ss-loading-equation{color:#176b53;margin-top:8px}
    [data-aaf-stock-summary] .ss-awaiting-load .ss-loading-warning{color:#9e3b33;margin-top:8px}
    [data-aaf-stock-summary] .ss-sold-equivalents{grid-column:1/-1}
    [data-aaf-stock-summary] .ss-sold-equivalents .ss-physical-equivalents{border-left:0;border-top:1px solid #c3d5e3;padding:8px 0 0;grid-template-columns:1fr 1fr;gap:8px}
    [data-aaf-stock-summary] .ss-sold-equivalents dd{font-size:17px}
    [data-aaf-stock-summary] .ss-kpi-sold .ss-physical-main{align-self:start}
    [data-aaf-stock-summary] .ss-sold-sales-values{display:grid;gap:10px;margin-top:14px;font-size:12px;line-height:1.5}
    [data-aaf-stock-summary] .ss-sold-sales-values>div{display:grid;gap:3px;border-top:1px solid #bdd2ef;padding-top:8px}
    [data-aaf-stock-summary] .ss-sold-sales-values b{font-size:19px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
    [data-aaf-stock-summary] .ss-sales-total-value>b{font-size:23px;color:#163d73}
    [data-aaf-stock-summary] .ss-sales-native{display:flex;flex-wrap:wrap;gap:3px 12px;font-weight:600}
    [data-aaf-stock-summary] .ss-sold-sales-values .ss-sales-settlement{gap:8px;margin-left:7px;padding-left:10px;border-top:0;border-left:3px solid #bdd2ef}
    [data-aaf-stock-summary] .ss-sales-settlement>div{display:grid;gap:2px}
    [data-aaf-stock-summary] .ss-sales-settlement b{font-size:16px}
    [data-aaf-stock-summary] .ss-sales-settlement .ss-settlement-unallocated{padding:7px;border-radius:6px;background:#fff7e6;color:#785018}
    [data-aaf-stock-summary] .ss-settlement-details{font-size:11px;border-top:1px solid #bdd2ef;padding-top:7px}
    [data-aaf-stock-summary] .ss-settlement-details>div{display:grid;gap:3px;margin-top:7px;padding:7px;background:#fff;border-radius:6px;overflow-wrap:anywhere}
    [data-aaf-stock-summary] .ss-settlement-details>div>b{font-size:12px}
    [data-aaf-stock-summary] .ss-settlement-equation{color:#176b53}
    [data-aaf-stock-summary] .ss-sold-sales-values .ss-sales-pending-value{border:1px solid #aac7e8;border-radius:8px;padding:8px;background:#fff}
    [data-aaf-stock-summary] .ss-sold-sales-values .ss-sales-pending-value b{display:block;margin-top:6px;font-size:15px}
    [data-aaf-stock-summary] .ss-sales-pending-value small{display:block}
    [data-aaf-stock-summary] .ss-sold-sales-values .ss-sales-value-warning{color:#9e3b33}
    [data-aaf-stock-summary] .ss-sales-value-basis{display:block;line-height:1.5}
    [data-aaf-stock-summary] .ss-price-gaps{width:100%;font-size:11px;color:#9e3b33}
    [data-aaf-stock-summary] .ss-price-gaps div{display:flex;justify-content:space-between;gap:12px;padding:3px 0}
    [data-aaf-stock-summary] .ss-kpi .ss-price-gaps b{font-size:11px;margin:0;color:inherit;letter-spacing:0}
    [data-aaf-stock-summary] .ss-kpi summary{cursor:pointer}
    [data-aaf-stock-summary] .ss-production-details table{width:100%;border-collapse:collapse;font-size:11px;margin:6px 0;color:#172b42;background:#fff}
    [data-aaf-stock-summary] .ss-production-details th,[data-aaf-stock-summary] .ss-production-details td{text-align:left;padding:7px 5px;border-bottom:1px solid #ecd8d5;white-space:normal}
    [data-aaf-stock-summary] .ss-production-details td:last-child,[data-aaf-stock-summary] .ss-production-details th:last-child{text-align:right}
    [data-aaf-stock-summary] .ss-production-details tfoot{font-weight:600}
    [data-aaf-stock-summary] .ss-price-gaps .ss-gap-editor{display:grid;grid-template-columns:minmax(0,1fr) 92px 74px;gap:8px;align-items:end;padding:9px 0;border-bottom:1px solid #e2e8f0;color:#172b42}
    [data-aaf-stock-summary] .ss-price-gaps .ss-gap-spec{display:grid;gap:3px;padding:0}
    [data-aaf-stock-summary] .ss-gap-editor label{display:grid;gap:3px;font-size:10px;color:#52657a}
    [data-aaf-stock-summary] .ss-gap-editor input,[data-aaf-stock-summary] .ss-gap-editor select{box-sizing:border-box;width:100%;min-width:0;border:1px solid #b9cddd;border-radius:6px;background:white;color:#172b42;padding:7px 6px;font:inherit;font-size:12px}
    [data-aaf-stock-summary] .ss-gap-editor input[aria-invalid="true"]{border-color:#b42332;background:#fff1f1}
    [data-aaf-stock-summary] .ss-price-gaps .ss-gap-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 0}
    [data-aaf-stock-summary] .ss-gap-actions button{border:0;border-radius:7px;padding:8px 10px;background:#117963;color:white;font:inherit;cursor:pointer}
    [data-aaf-stock-summary] .ss-gap-actions button:disabled{opacity:.5;cursor:default}
    [data-aaf-stock-summary] .ss-partition-error{grid-column:1/-1;color:#9e3b33;background:#fff6f4;padding:12px;border-radius:8px}
    [data-aaf-stock-summary] .ss-kpi-sold{background:#eff6ff;border-color:#bdd2ef;color:#24528a}
    [data-aaf-stock-summary] .ss-kpi-reserved{background:#fff9ed;border-color:#e5d5ad;color:#785b24}
    [data-aaf-stock-summary] .ss-kpi-free{background:#e4f6f0;border-color:#8bcdba;color:#06634e}
    [data-aaf-stock-summary] .ss-sales-summary-source{font-size:13px;color:#334e68;margin:0 0 12px;padding:11px 14px;background:#f0f6fb;border-left:4px solid #48799b;border-radius:4px;line-height:1.75}
    [data-aaf-stock-summary] .ss-strip-quantity{font-size:13px;margin-top:6px;color:#52657a}
    [data-aaf-stock-summary] .ss-sold-loading{display:grid;grid-template-columns:1fr 1fr;gap:10px;grid-column:1/-1;border-top:1px solid #bdd2ef;padding-top:10px}
    [data-aaf-stock-summary] .ss-sold-loading div{display:flex;flex-direction:column;gap:4px;background:#ffffffa6;border:1px solid #d3e2f4;border-radius:8px;padding:8px 10px;min-width:0}
    [data-aaf-stock-summary] .ss-sold-loading span{font-size:12px;color:#52657a}
    [data-aaf-stock-summary] .ss-sold-loading b{font-size:15px;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-values{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px;margin:20px 0;font-size:12px;color:#52657a}
    [data-aaf-stock-summary] .ss-values b{display:block;color:#172b42;font-size:19px;font-weight:600;margin-top:4px}
    [data-aaf-stock-summary] .ss-help{font-size:12px;color:#52657a;line-height:1.8;margin:12px 0 18px}
    #stock-summary [data-stock-declutter-hide]{display:none!important}
    #stock-summary .ss-production-grade>ul>li[data-production-spec]{flex-wrap:wrap;gap:6px 12px}
    #stock-summary .ss-production-customers{flex:0 0 100%;min-width:0;margin-top:6px;padding:10px 12px;background:#f4f8f6;border:1px solid #d5e3dc;border-radius:10px;white-space:normal;font-size:14px;line-height:1.55}
    #stock-summary .ss-production-customers ul{list-style:none;padding:0;margin:6px 0 0}
    #stock-summary .ss-production-customers li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 16px;padding:8px 0;border-bottom:1px solid #dce7e1;align-items:start}
    #stock-summary .ss-production-customers li:last-child{border-bottom:0}
    #stock-summary .ss-production-customers li span{min-width:0;overflow-wrap:anywhere}
    #stock-summary .ss-production-customers li>b{font-variant-numeric:tabular-nums;text-align:right;font-size:14px}
    #stock-summary .ss-production-customers small{display:block;font-size:13px;font-weight:400;color:#546b60;white-space:normal}
    #stock-summary .ss-production-customers-pending{color:#8b5a20;font-size:13px}
    @media(max-width:600px){#stock-summary .ss-production-customers li{grid-template-columns:1fr;gap:4px}#stock-summary .ss-production-customers li>b{text-align:left}}
    #stock-summary [data-stock-declutter-controls]{margin:12px 0}
    #stock-summary #stock-owner-plan-tools [data-stock-price-panel-host]{margin:12px 0}
    [data-aaf-stock-summary] .ss-section-title{display:flex;align-items:center;gap:10px;margin:30px 0 15px;border-bottom:1px solid #cfdae4;padding-bottom:12px;flex-wrap:wrap}
    [data-aaf-stock-summary] .ss-section-title>span{background:#142c42;color:white;font-size:12px;padding:5px 8px;border-radius:6px}
    [data-aaf-stock-summary] .ss-section-title h3{margin:0;font-size:20px;font-weight:700}
    [data-aaf-stock-summary] .ss-section-title small{margin-left:auto;color:#52657a;font-size:12px}
    [data-aaf-stock-summary] .ss-groups{display:grid;grid-template-columns:1fr;gap:20px;align-items:start;min-width:0}
    [data-aaf-stock-summary] .ss-group{border:1px solid #d4dee7;border-radius:10px;overflow:hidden;min-width:0}
    [data-aaf-stock-summary] .ss-group-heading{padding:9px 10px;background:#edf3f7;display:flex;justify-content:space-between;align-items:baseline;gap:6px;flex-wrap:wrap}
    [data-aaf-stock-summary] .ss-group h3{margin:0;font-weight:700;font-size:13px}
    [data-aaf-stock-summary] .ss-group-heading small{font-size:9px;color:#64748b}
    [data-aaf-stock-summary] .ss-group-scroll{width:100%;max-width:100%;overflow-x:auto;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;container-type:inline-size}
    [data-aaf-stock-summary] .ss-group-scroll:focus-visible{outline:2px solid #2563eb;outline-offset:-2px}
    [data-aaf-stock-summary] table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px}
    [data-aaf-stock-summary] th,[data-aaf-stock-summary] td{padding:9px 10px;text-align:left;vertical-align:top;border-bottom:1px solid #dde5ec;overflow-wrap:anywhere;white-space:normal}
    [data-aaf-stock-summary] th{font-weight:600}
    [data-aaf-stock-summary] thead{background:#edf3f7;color:#3b5268}
    [data-aaf-stock-summary] thead th{font-size:11px;vertical-align:middle}
    [data-aaf-stock-summary] .ss-num{text-align:right;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-free{color:#08654f;font-weight:700;background:#f0faf6}
    [data-aaf-stock-summary] .ss-group table{table-layout:fixed;font-size:11px;min-width:1080px;line-height:1.5}
    [data-aaf-stock-summary] .ss-group th,[data-aaf-stock-summary] .ss-group td{padding:7px 3px}
    [data-aaf-stock-summary] .ss-group thead th{font-size:10px}
    [data-aaf-stock-summary] .ss-group thead tr:first-child th:nth-child(1){width:5%}
    [data-aaf-stock-summary] .ss-group thead tr:first-child th:nth-child(2){width:4%}
    [data-aaf-stock-summary] .ss-group thead tr:first-child th:nth-child(n+3):nth-child(-n+7){width:9%}
    [data-aaf-stock-summary] .ss-group thead tr:first-child th:nth-child(8){width:24%}
    [data-aaf-stock-summary] .ss-group thead tr:first-child th:nth-child(9),[data-aaf-stock-summary] .ss-group thead tr:first-child th:nth-child(10){width:11%}
    [data-aaf-stock-summary] .ss-group thead small{font-size:9px;font-weight:400;white-space:normal}
    [data-aaf-stock-summary] .ss-thickness-help{font-size:10px;color:#52657a;margin:0 0 8px}
    [data-aaf-stock-summary] button.ss-thickness-toggle{display:inline-flex;align-items:center;gap:3px;min-height:28px;padding:2px 0;border-radius:3px;background:transparent;color:#234c7b;font:inherit;font-weight:700;white-space:nowrap}
    [data-aaf-stock-summary] .ss-thickness-toggle:focus-visible{outline:3px solid #268fcb;outline-offset:2px}
    [data-aaf-stock-summary] .ss-thickness-marker{width:8px;flex-shrink:0}
    [data-aaf-stock-summary] .ss-thickness-grades[hidden]{display:none!important}
    [data-aaf-stock-summary] .ss-physical-line{display:block;white-space:nowrap}
    [data-aaf-stock-summary] .ss-physical-share{display:inline!important;font-weight:500;color:#435e55;margin-inline-start:.25em}
    [data-aaf-stock-summary] .ss-size-detail-row[hidden]{display:none!important}
    [data-aaf-stock-summary] .ss-thickness-grades .ss-size-detail-row>td{padding:6px;border-inline-start:3px solid #96b6a1}
    [data-aaf-stock-summary] table.ss-native-sizes{width:100%;min-width:0;background:#f8fbf8;border:1px solid #b9cbbf}
    [data-aaf-stock-summary] .ss-native-sizes caption{text-align:left;padding:5px 8px;color:#2d4f48;font-weight:bold}
    [data-aaf-stock-summary] .ss-group table.ss-native-sizes thead tr:first-child th:nth-child(n){width:auto}
    [data-aaf-stock-summary] .ss-group table.ss-native-sizes thead tr:first-child th:first-child{width:25%}
    [data-aaf-stock-summary] .ss-group table.ss-native-sizes th{white-space:normal}
    @media(max-width:1300px){[data-aaf-stock-summary] .ss-group .ss-physical-share{display:block!important;margin:0}}
    [data-aaf-stock-summary] .ss-thickness-grades th{padding-left:8px;border-left:3px solid #a7c5df;background:#f2f7fb;color:#34556e;font-size:10px}
    [data-aaf-stock-summary] .ss-thickness-grades td{border-bottom-style:dashed}
    [data-aaf-stock-summary] .ss-thickness-grades [data-thickness-production-control]>td{padding:10px;background:#f7fafc;text-align:left;white-space:normal}
    [data-aaf-stock-summary] .ss-thickness-production-tools{display:flex;justify-content:flex-start}
    [data-aaf-stock-summary] button.ss-production-toggle{min-height:40px;padding:8px 12px;border:1px solid #c57d30;border-radius:7px;background:#fff6e9;color:#74420b;font-size:12px;white-space:normal}
    [data-aaf-stock-summary] .ss-production-toggle:focus-visible{outline:3px solid #268fcb;outline-offset:2px}
    [data-aaf-stock-summary] .ss-thickness-production[hidden]{display:none!important}
    [data-aaf-stock-summary] .ss-thickness-production{box-sizing:border-box;margin-top:10px;padding:12px;border:1px solid #e2c9a8;border-radius:8px;background:white;color:#253c50;font-size:11px;line-height:1.6;width:min(760px,calc(100vw - 96px));width:min(100%,calc(100cqw - 24px));max-width:780px;overflow-wrap:anywhere}
    [data-aaf-stock-summary] .ss-thickness-production h4{margin:0 0 7px;font-size:14px;color:#74420b}
    [data-aaf-stock-summary] .ss-production-basis,[data-aaf-stock-summary] .ss-production-note{font-size:10px;color:#52657a;margin:6px 0}
    [data-aaf-stock-summary] .ss-production-warning,[data-aaf-stock-summary] .ss-production-pending,[data-aaf-stock-summary] .ss-production-fraction{padding:7px 9px;background:#fff3d8;border-left:3px solid #d59b3e;white-space:normal}
    [data-aaf-stock-summary] .ss-production-grade{margin:10px 0;border:1px solid #dce5ec;border-radius:6px;overflow:hidden;break-inside:avoid}
    [data-aaf-stock-summary] .ss-production-grade h5,[data-aaf-stock-summary] .ss-production-total{display:flex;flex-wrap:wrap;justify-content:space-between;gap:5px 12px;margin:0;padding:7px 9px;background:#edf4f8;font-size:12px}
    [data-aaf-stock-summary] .ss-production-grade ul{list-style:none;margin:0;padding:0}
    [data-aaf-stock-summary] .ss-production-grade li{display:flex;flex-wrap:wrap;justify-content:space-between;gap:5px 12px;padding:6px 9px;border-top:1px dashed #dce5ec}
    [data-aaf-stock-summary] .ss-production-grade b,[data-aaf-stock-summary] .ss-production-total b{font-variant-numeric:tabular-nums;color:#8b4a0a}
    [data-aaf-stock-summary].ss-export .ss-thickness-marker{display:none}
    [data-aaf-stock-summary].ss-export .ss-thickness-production-tools{display:none}
    @media print{[data-aaf-stock-summary] .ss-thickness-production-tools{display:none}}
    @media print{[data-aaf-stock-summary] .ss-thickness-marker{display:none}[data-aaf-stock-summary] .ss-thickness-toggle{color:inherit!important}}
    [data-aaf-stock-summary] .ss-group td.ss-num{white-space:nowrap}
    [data-aaf-stock-summary] .ss-group .ss-equivalent{background:#eff5ff;color:#234c7b}
    [data-aaf-stock-summary] .ss-group .ss-reserved-stock{background:#f0f7fb;color:#2c526d}
    [data-aaf-stock-summary] .ss-group .ss-reserved-production{background:#fff1e8;color:#944a15}
    [data-aaf-stock-summary] .ss-combined-total th,[data-aaf-stock-summary] .ss-combined-total td{border-top:2px solid #9bb8d5;background:#e2edfb!important;color:#234c7b}
    [data-aaf-stock-summary] .ss-combined-total small{display:block;font-weight:400;font-size:10px;white-space:normal}
    [data-aaf-stock-summary] .ss-group .ss-aging-mail{background:#fff8df;color:#72551c}
    [data-aaf-stock-summary] .ss-group .ss-aging-mail-group{text-align:center;background:#f8e9b9;color:#624812;border-bottom:1px solid #d8c68e}
    [data-aaf-stock-summary] .ss-group .ss-aging-over{font-weight:700;color:#9a4d12}
    [data-aaf-stock-summary] .ss-group tfoot{font-weight:700;background:#edf3f7;border-top:2px solid #bacbd9}
    [data-aaf-stock-summary].ss-export .ss-groups{grid-template-columns:1fr}
    [data-aaf-stock-summary].ss-export .ss-sales-block{display:none}
    [data-aaf-stock-summary].ss-export .ss-group-scroll{overflow:visible}
    [data-aaf-stock-summary] .ss-conversion-help{font-size:13px}
    @media(max-width:1450px){[data-aaf-stock-summary]:not(.ss-export) .ss-groups{grid-template-columns:1fr}}
    @media(max-width:540px){[data-aaf-stock-summary]:not(.ss-export) .ss-group table{table-layout:fixed}[data-aaf-stock-summary]:not(.ss-export) .ss-group th,[data-aaf-stock-summary]:not(.ss-export) .ss-group td{padding:8px 3px}[data-aaf-stock-summary]:not(.ss-export) .ss-group td.ss-num,[data-aaf-stock-summary]:not(.ss-export) .ss-group thead small{white-space:normal}}
    [data-aaf-stock-summary] .ss-aging{padding:12px;border:1px solid #dccba7;border-radius:10px;background:#fffaf0;margin-top:14px}
    [data-aaf-stock-summary] .ss-aging h3{margin:0 0 7px;font-size:13px;font-weight:600}
    [data-aaf-stock-summary] .ss-aging-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
    [data-aaf-stock-summary] .ss-aging-grid small{font-size:10px}
    [data-aaf-stock-summary] .ss-aging-grid b{display:inline-block;font-size:16px;font-weight:600;margin-right:7px}
    [data-aaf-stock-summary] .ss-aging-grid small{display:block}
    [data-aaf-stock-summary] .ss-aging-grid span,[data-aaf-stock-summary] .ss-aging p{font-size:10px;color:#756347}
    [data-aaf-stock-summary] .ss-aging p{margin:5px 0 0}
    [data-aaf-stock-summary] .ss-aging-chart{border:1px solid #eadbbd;border-radius:8px;background:#fffdf7;padding:8px;margin-top:7px;min-width:0}
    [data-aaf-stock-summary] .ss-aging-chart>h4{font-size:10px;margin:0 0 4px;color:#574b3c}
    [data-aaf-stock-summary] .ss-aging-chart-main{display:grid;grid-template-columns:minmax(0,1fr) 195px;gap:10px;align-items:start;min-width:0}
    [data-aaf-stock-summary] .ss-aging-svg{display:block;width:100%;height:190px}
    [data-aaf-stock-summary] .ss-aging-gridline{stroke:#eadfca;stroke-width:1}
    [data-aaf-stock-summary] .ss-aging-axisline{stroke:#9d8b6c;stroke-width:1.2}
    [data-aaf-stock-summary] .ss-aging-axis{fill:#756347;font-size:11px}
    [data-aaf-stock-summary] .ss-aging-label{fill:#574b3c;font-size:11px}
    [data-aaf-stock-summary] .ss-aging-insights{border-left:1px solid #eadbbd;padding-left:12px;min-width:0}
    [data-aaf-stock-summary] .ss-aging-insights h4{font-size:10px;margin:0 0 4px;color:#574b3c}
    [data-aaf-stock-summary] .ss-aging-insights div{border-top:1px solid #f0e7d6;padding:3px 0}
    [data-aaf-stock-summary] .ss-aging-insights span{display:block;color:#756347;font-size:9px}
    [data-aaf-stock-summary] .ss-aging-insights b{display:block;color:#172b42;font-size:10px;font-weight:600}
    [data-aaf-stock-summary] .ss-aging-legend{display:flex;flex-wrap:wrap;gap:6px 12px;border-top:1px solid #eadbbd;padding-top:8px;margin-top:4px;color:#574b3c;font-size:10px}
    [data-aaf-stock-summary] .ss-aging-legend span{display:inline-flex;align-items:center;gap:4px}
    [data-aaf-stock-summary] .ss-aging-legend i{display:inline-block;width:10px;height:10px;border-radius:2px}
    [data-aaf-stock-summary] .ss-aging-total{margin-top:8px;color:#756347;font-size:10px;text-align:right}
    [data-aaf-stock-summary] .ss-aging-basis-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0}
    [data-aaf-stock-summary] .ss-aging-basis{padding:14px;border:1px solid #e6d9b9;border-radius:12px;background:#fffdf7;min-width:0}
    [data-aaf-stock-summary] .ss-aging-basis span,[data-aaf-stock-summary] .ss-aging-basis small{display:block;font-size:11px;color:#5f6350}
    [data-aaf-stock-summary] .ss-aging-basis b{display:block;font-size:25px;font-weight:700;color:#27473a;font-variant-numeric:tabular-nums;margin:4px 0;overflow-wrap:anywhere}
    [data-aaf-stock-summary] .ss-aging-basis-strip{border-style:dashed;background:#f3f7f3}
    [data-aaf-stock-summary] .ss-aging-basis-combined{background:#eaf2e5;border-color:#b9cfad}
    [data-aaf-stock-summary] .ss-aging-projected-buckets{border-top:1px solid #eadbbd;padding-top:12px;margin-top:12px}
    [data-aaf-stock-summary] .ss-aging-strip-key{background:#496c65;border:1px dashed #173d34}
    [data-aaf-stock-summary] .ss-aging-raw{margin-top:14px;padding-top:10px;border-top:1px solid #e6d9b9}
    [data-aaf-stock-summary] .ss-aging-raw summary{cursor:pointer;font-size:11px;color:#756347;font-weight:600}
    [data-aaf-stock-summary] .ss-aging-raw[open] summary{margin-bottom:12px}
    [data-aaf-stock-summary] .ss-aging-pending,[data-aaf-stock-summary] .ss-aging-adjustment{padding:12px;border:1px solid #dbb36c;background:#fff1d8;border-radius:8px;font-size:12px;color:#7b4a12}
    [data-aaf-stock-summary] .ss-aging-adjustment span{display:block;margin-top:6px}
    @media(max-width:640px){[data-aaf-stock-summary]:not(.ss-export) .ss-aging-basis-grid{grid-template-columns:1fr}[data-aaf-stock-summary]:not(.ss-export) .ss-aging-basis b{font-size:24px}}
    @media(max-width:760px){[data-aaf-stock-summary]:not(.ss-export) .ss-aging-chart-main{grid-template-columns:1fr}[data-aaf-stock-summary]:not(.ss-export) .ss-aging-insights{border-left:0;border-top:1px solid #eadbbd;padding:10px 0 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}[data-aaf-stock-summary]:not(.ss-export) .ss-aging-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
    [data-aaf-stock-summary] .ss-detail-group{margin-bottom:24px;border:1px solid #bacbd9;border-radius:9px;overflow:hidden}
    [data-aaf-stock-summary] .ss-band{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 14px;background:#213e56;color:white}
    [data-aaf-stock-summary] .ss-band h4{margin:0;font-size:17px;font-weight:600}
    [data-aaf-stock-summary] .ss-band span{font-size:12px;color:#d1e2ef}
    [data-aaf-stock-summary] .ss-detail{font-size:13px}
    [data-aaf-stock-summary] .ss-detail th,[data-aaf-stock-summary] .ss-detail td{padding:10px 8px}
    [data-aaf-stock-summary] .ss-stock-row{font-weight:600}
    [data-aaf-stock-summary] .ss-stock-row small{display:block;color:#62778b;font-weight:400;font-size:10px}
    [data-aaf-stock-summary] .ss-grade{display:inline-block;background:#edf2f7;border-radius:4px;padding:1px 4px;font-size:12px}
    [data-aaf-stock-summary] .ss-description>td{padding:8px 12px 14px!important;border-bottom:2px solid #bacbd9;background:#f8fafc;color:#52657a;font-size:10px;line-height:1.8}
    [data-aaf-stock-summary] .ss-manual{color:#966215}
    [data-aaf-stock-summary] .ss-memos{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:8px;border-top:1px dashed #cbd8e3;padding-top:8px}
    [data-aaf-stock-summary] .ss-memos b{color:#27465d;font-size:11px}
    [data-aaf-stock-summary] .ss-text{white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;color:#172b42;line-height:1.65}
    [data-aaf-stock-summary] .ss-memos small{display:block;margin-top:5px;font-size:10px;color:#62778b}
    [data-aaf-stock-summary] .ss-grand{background:#e4f6f0;border:1px solid #87c8b6;border-radius:10px;padding:18px;display:flex;gap:20px;justify-content:space-between;align-items:center;flex-wrap:wrap;color:#08654f}
    [data-aaf-stock-summary] .ss-grand strong{display:block;font-size:25px;font-weight:700}
    [data-aaf-stock-summary] .ss-grand span{font-size:12px}
    [data-aaf-stock-summary] .ss-footer{display:flex;justify-content:space-between;gap:20px;border-top:1px solid #cbd8e3;padding-top:20px;margin-top:24px;font-size:11px;color:#52657a;line-height:1.8}
    [data-aaf-stock-summary] .ss-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
    @media(max-width:1100px){[data-aaf-stock-summary]:not(.ss-export) .ss-hero{flex-wrap:wrap}}
    @media(max-width:900px){[data-aaf-stock-summary]:not(.ss-export) .ss-kpis{display:flex;flex-direction:column}}
    @media(max-width:420px){[data-aaf-stock-summary]:not(.ss-export) .ss-kpi{grid-template-columns:1fr}[data-aaf-stock-summary]:not(.ss-export) .ss-physical-equivalents{padding:12px 0 0;border-left:0;border-top:1px solid #c3d5e3;grid-template-columns:1fr 1fr;gap:8px}[data-aaf-stock-summary]:not(.ss-export) .ss-physical-equivalents dd{font-size:17px}}
    @media(max-width:800px){[data-aaf-stock-summary]:not(.ss-export) .ss-content{padding:12px}[data-aaf-stock-summary]:not(.ss-export) .ss-hero{padding:20px;flex-wrap:wrap}[data-aaf-stock-summary]:not(.ss-export) .ss-hero h2{font-size:25px}[data-aaf-stock-summary]:not(.ss-export) .ss-kpis,[data-aaf-stock-summary]:not(.ss-export) .ss-values{grid-template-columns:1fr 1fr}[data-aaf-stock-summary]:not(.ss-export) .ss-groups{grid-template-columns:1fr}[data-aaf-stock-summary]:not(.ss-export) .ss-detail{font-size:10px}[data-aaf-stock-summary]:not(.ss-export) .ss-detail th,[data-aaf-stock-summary]:not(.ss-export) .ss-detail td{padding:6px 3px}[data-aaf-stock-summary]:not(.ss-export) .ss-band{flex-wrap:wrap}[data-aaf-stock-summary]:not(.ss-export) .ss-aging-grid b{font-size:17px}[data-aaf-stock-summary]:not(.ss-export) .ss-kpi strong{font-size:26px}[data-aaf-stock-summary]:not(.ss-export) .ss-footer{flex-direction:column}}
    [data-aaf-stock-summary] .ss-daily-overview{background:#fff;scroll-margin-top:14px}
    [data-aaf-stock-summary] .ss-overview-header{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;border-top:2px solid #183e56;padding-top:14px}
    [data-aaf-stock-summary] .ss-overview-header span{font-size:10px;letter-spacing:1.5px;color:#52748a}
    [data-aaf-stock-summary] .ss-overview-header h3{margin:3px 0;font-size:22px;color:#183e56}
    [data-aaf-stock-summary] .ss-overview-header small{font-size:11px;color:#52657a}
    [data-aaf-stock-summary] .ss-overview-actions{display:flex;gap:6px;flex-wrap:wrap}
    [data-aaf-stock-summary] .ss-overview-actions button{font-size:11px;padding:8px 10px;border:1px solid #bad1d5;border-radius:7px;background:#eff7f6;color:#185b55}
    [data-aaf-stock-summary] .ss-overview-actions .ss-overview-download{background:#0d7669;color:white}
    [data-aaf-stock-summary] .ss-overview-source,[data-aaf-stock-summary] .ss-overview-footer{font-size:10px;color:#52657a;line-height:1.6;margin:9px 0}
    [data-aaf-stock-summary] .ss-daily-overview .ss-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch}
    [data-aaf-stock-summary] .ss-kpi[data-stock-card]{display:flex;flex-direction:column;align-items:stretch;gap:10px;padding:16px 18px;min-width:0}
    [data-aaf-stock-summary] .ss-card-overview-wrap{flex:1}
    [data-aaf-stock-summary] .ss-card-overview{display:flex;flex-direction:column;gap:7px;min-width:0}
    [data-aaf-stock-summary] .ss-overview-quantity{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 8px}
    [data-aaf-stock-summary] .ss-overview-quantity strong{font-size:31px;margin:0;line-height:1.2}
    [data-aaf-stock-summary] .ss-overview-quantity span{font-size:11px}
    [data-aaf-stock-summary] .ss-overview-quantity small{flex-basis:100%;font-size:12px}
    [data-aaf-stock-summary] .ss-overview-value{border-top:1px solid #c6d7df;padding-top:7px;display:grid;gap:2px}
    [data-aaf-stock-summary] .ss-overview-value>span{font-size:11px}
    [data-aaf-stock-summary] .ss-overview-value>b{font-size:23px;line-height:1.35;color:#183e56;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
    [data-aaf-stock-summary] .ss-overview-value-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
    [data-aaf-stock-summary] .ss-overview-value-pair .ss-overview-value{min-width:0}
    [data-aaf-stock-summary] .ss-overview-value-pair .ss-overview-value>b{font-size:20px}
    [data-aaf-stock-summary] .ss-physical-free-estimate{color:#17623e}
    [data-aaf-stock-summary] .ss-category-free-summary{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px;border-radius:9px;padding:8px 10px;margin-top:7px;background:#edf7ee;color:#17623e;font-size:12px}
    [data-aaf-stock-summary] .ss-category-free-summary b{font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-category-free-summary>div{display:grid;gap:2px}
    [data-aaf-stock-summary] .ss-category-free-summary>div>span{font-size:10px}
    [data-aaf-stock-summary] .ss-category-free-summary>div>b{font-size:13px}
    [data-aaf-stock-summary] .ss-category-free-value{text-align:right;margin-left:auto}
    [data-aaf-stock-summary] .ss-category-free-value small{display:block;line-height:1.5;font-weight:500}
    @media(max-width:520px){[data-aaf-stock-summary] .ss-overview-value-pair{grid-template-columns:1fr;gap:8px}}
    [data-aaf-stock-summary] .ss-overview-breakdown{display:grid;gap:4px}
    [data-aaf-stock-summary] .ss-overview-row{display:flex;justify-content:space-between;align-items:baseline;gap:3px 12px;font-size:11px;flex-wrap:wrap}
    [data-aaf-stock-summary] .ss-overview-row>b{font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;text-align:right;margin-left:auto}
    [data-aaf-stock-summary] .ss-physical-composition{display:grid;gap:7px;padding:8px 10px;border:1px solid #c7d9e5;border-radius:8px;background:#ffffff80}
    [data-aaf-stock-summary] .ss-physical-group{display:grid;gap:2px;min-width:0}
    [data-aaf-stock-summary] .ss-physical-group+.ss-physical-group{border-top:1px dashed #c7d9e5;padding-top:6px}
    [data-aaf-stock-summary] .ss-physical-group-heading{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:3px 10px;font-size:11px;line-height:1.5}
    [data-aaf-stock-summary] .ss-physical-group-heading>b{font-size:13px;font-variant-numeric:tabular-nums;margin-left:auto}
    [data-aaf-stock-summary] .ss-physical-group[data-physical-group="nonstandard"] .ss-physical-group-heading{color:#80521e}
    [data-aaf-stock-summary] .ss-physical-grades{display:block;line-height:1.7;font-size:10px;color:#52657a;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-physical-grade{display:inline-block}
    [data-aaf-stock-summary] .ss-free-followup-panel{border:1px solid #b8d2bd;border-radius:12px;background:#ffffffa6;overflow:hidden}
    [data-aaf-stock-summary] .ss-free-followup-panel>summary{padding:12px 14px;cursor:pointer;font-size:13px;font-weight:700;color:#205d40}
    [data-aaf-stock-summary] .ss-kpi-free:has([data-free-followup-panel][open]){grid-column:1/-1}
    [data-aaf-stock-summary] .ss-free-linked-editors{padding:0 14px 14px;font-size:12px;color:#294f40}
    [data-aaf-stock-summary] .ss-free-linked-editors p{margin:8px 0}
    [data-aaf-stock-summary] .ss-free-linked-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:10px 0}
    [data-aaf-stock-summary] .ss-free-linked-actions button,[data-aaf-stock-summary] .ss-free-linked-editors .plainbutton{font:inherit;padding:8px 12px;border-radius:8px;border:1px solid #a9c5b1;background:#eff8ef;color:#205d40;cursor:pointer}
    [data-aaf-stock-summary] .ss-free-linked-actions button:disabled,[data-aaf-stock-summary] .ss-free-linked-editors .plainbutton:disabled{opacity:.5;cursor:default}
    [data-aaf-stock-summary] .ss-free-linked-scroll{max-height:580px;overflow:auto;border:1px solid #d2dfd4;border-radius:8px}
    [data-aaf-stock-summary] .ss-free-linked-scroll table{width:100%;min-width:960px;border-collapse:collapse;font-size:12px}
    [data-aaf-stock-summary] .ss-free-linked-scroll :is(th,td){padding:10px 8px;border-bottom:1px solid #dbe6dc;vertical-align:top;text-align:left;line-height:1.55}
    [data-aaf-stock-summary] .ss-free-linked-scroll thead th{position:sticky;top:0;z-index:1;background:#e6efe3;color:#294f40;font-weight:700}
    [data-aaf-stock-summary] .ss-free-linked-scroll tbody tr:nth-child(even){background:#f5f8f0a6}
    [data-aaf-stock-summary] .ss-free-linked-scroll tbody tr>td:nth-child(1){min-width:150px}
    [data-aaf-stock-summary] .ss-free-linked-scroll tbody tr>td:nth-child(2),[data-aaf-stock-summary] .ss-free-linked-scroll tbody tr>td:nth-child(3){font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
    [data-aaf-stock-summary] .ss-free-linked-scroll tbody tr>td:nth-child(4),[data-aaf-stock-summary] .ss-free-linked-scroll tbody tr>td:nth-child(7){width:24%;min-width:220px}
    [data-aaf-stock-summary] .ss-free-linked-scroll small,[data-aaf-stock-summary] .ss-free-linked-editors .tracking-source{display:block;font-size:10px;color:#61766b;overflow-wrap:anywhere}
    [data-aaf-stock-summary] .ss-free-linked-scroll textarea{box-sizing:border-box;width:100%;min-height:74px;resize:vertical;border:1px solid #bacfc0;border-radius:8px;padding:9px;background:#fffefa;color:#234333;font:inherit}
    [data-aaf-stock-summary] .ss-free-linked-scroll textarea:disabled{background:#edf0ec;color:#63716a}
    [data-aaf-stock-summary] .ss-free-linked-scroll tfoot{font-weight:700;background:#e6efe3}
    [data-aaf-stock-summary] .ss-free-linked-editors :is(.conflict,.note-conflict){color:#9b4b13;background:#fff0d9;padding:6px;border-radius:6px}
    [data-aaf-stock-summary] .ss-free-linked-editors pre{white-space:pre-wrap;overflow-wrap:anywhere}
    [data-aaf-stock-summary] .ss-free-allocation-basis{font-size:11px;border-top:1px solid #cedfd3;padding-top:8px}
    [data-aaf-stock-summary] .ss-free-allocation-basis>summary{cursor:pointer;color:#61766b}
    [data-aaf-stock-summary].ss-export [data-free-followup-panel],[data-aaf-stock-summary].ss-overview-export [data-free-followup-panel]{display:none!important}
    [data-aaf-stock-summary] .ss-physical-grade-list{display:grid;gap:3px;min-width:0}
    [data-aaf-stock-summary] .ss-physical-grade-hint{font-size:10px;color:#52657a;margin:3px 0}
    [data-aaf-stock-summary] .ss-physical-grade-detail{min-width:0;border-radius:7px;border:1px solid transparent}
    [data-aaf-stock-summary] .ss-physical-grade-detail>summary{display:flex;align-items:center;gap:6px;padding:6px 5px;cursor:pointer;list-style:none;font-size:11px;font-weight:600;color:#254f42;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-physical-grade-detail>summary::-webkit-details-marker{display:none}
    [data-aaf-stock-summary] .ss-physical-grade-detail>summary::before{content:'›';font-size:16px;line-height:1;transition:transform .12s}
    [data-aaf-stock-summary] .ss-physical-grade-detail[open]>summary::before{transform:rotate(90deg)}
    [data-aaf-stock-summary] .ss-physical-grade-detail>summary>small{margin-left:auto;font-size:9px;font-weight:400;white-space:nowrap;color:#61766b}
    [data-aaf-stock-summary] .ss-grade-summary-line{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 10px;min-width:0}
    [data-aaf-stock-summary] .ss-grade-summary-value{font-weight:700;color:#166746;font-variant-numeric:tabular-nums}
    [data-aaf-stock-summary] .ss-grade-summary-value>small{display:block;font-size:9px;font-weight:400;line-height:1.5}
    [data-aaf-stock-summary] .ss-physical-grade-detail>summary:focus-visible{outline:2px solid #27745e;outline-offset:2px;border-radius:6px}
    [data-aaf-stock-summary] .ss-physical-grade-detail[open]{background:#fffef7;border-color:#d4dfce}
    [data-aaf-stock-summary] .ss-physical-items{padding:0 7px 7px;min-width:0}
    [data-aaf-stock-summary] .ss-physical-item-head,[data-aaf-stock-summary] .ss-physical-item,[data-aaf-stock-summary] .ss-physical-item-total{display:grid;grid-template-columns:minmax(29px,.6fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1.65fr);gap:4px;align-items:baseline}
    [data-aaf-stock-summary] .ss-physical-item-head{font-size:9px;color:#52657a;line-height:1.5;padding:5px 0;border-bottom:1px solid #dce5d7}
    [data-aaf-stock-summary] .ss-physical-item-size{font-size:10px;font-weight:600;color:#52657a;padding:7px 0 2px}
    [data-aaf-stock-summary] .ss-physical-item{font-size:10px;font-variant-numeric:tabular-nums;padding:6px 0;border-bottom:1px dotted #e0e7dc}
    [data-aaf-stock-summary] .ss-physical-item:last-child{border-bottom:0}
    [data-aaf-stock-summary] .ss-physical-item>b,[data-aaf-stock-summary] .ss-physical-item-total>b,[data-aaf-stock-summary] .ss-physical-item-head>span:not(:first-child){text-align:right;overflow-wrap:anywhere}
    [data-aaf-stock-summary] .ss-physical-item-total{margin-top:5px;padding:9px 0 7px;border-top:2px solid #a8c2aa;border-bottom:1px solid #d4dfce;background:#edf4e8;font-size:10px;font-weight:700;font-variant-numeric:tabular-nums;color:#254f42}
    [data-aaf-stock-summary] .ss-physical-item-total>span>small{display:block;font-size:9px;font-weight:400}
    [data-aaf-stock-summary] .ss-physical-item>span>small{font-size:9px;font-weight:400;color:#52657a}
    [data-aaf-stock-summary] .ss-physical-item-free{color:#167051}
    [data-aaf-stock-summary] .ss-physical-item-value{color:#167051;font-size:10px}
    [data-aaf-stock-summary] .ss-physical-value-note{display:block;margin-top:7px;font-size:9px;line-height:1.5;color:#52657a}
    [data-aaf-stock-summary] .ss-physical-free-basis{font-size:10px;line-height:1.5}
    [data-aaf-stock-summary] .ss-physical-subset-note{font-size:10px;color:#52657a}
    [data-aaf-stock-summary] .ss-physical-equivalent-breakdown{display:grid;gap:9px}
    [data-aaf-stock-summary] .ss-physical-equivalent{display:grid;gap:5px}
    [data-aaf-stock-summary] .ss-physical-equivalent+.ss-physical-equivalent{border-top:1px solid #c7d9e5;padding-top:8px}
    [data-aaf-stock-summary] .ss-physical-subset{margin-left:6px;padding-left:9px;border-left:2px solid #c7d9e5;display:grid;gap:2px}
    [data-aaf-stock-summary] .ss-physical-subset .ss-overview-row{font-size:10px}
    [data-aaf-stock-summary] .ss-physical-subset .ss-overview-row>b{font-size:11px}
    [data-aaf-stock-summary] .ss-overview-receipts{display:grid;gap:4px;border-bottom:1px solid #c6d7df;padding-bottom:6px;margin-bottom:2px}
    [data-aaf-stock-summary] .ss-card-overview .ss-overview-warning{color:#a13e27;font-size:10px;line-height:1.5}
    [data-aaf-stock-summary] .ss-card-overview .ss-overview-basis{font-size:10px;line-height:1.5;border-top:1px solid #c6d7df;padding-top:5px}
    [data-aaf-stock-summary] button.ss-card-toggle{font-size:10px;padding:6px 9px;color:inherit;background:#ffffff99;border:1px solid #b7cdd5;border-radius:6px;align-self:flex-start;line-height:1.4}
    [data-aaf-stock-summary] .ss-card-detail-content{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px 18px;align-items:center;min-width:0}
    [data-aaf-stock-summary] .ss-card-detail-content[hidden],[data-aaf-stock-summary] .ss-card-overview-wrap[hidden]{display:none!important}
    /* Owner-selected explanatory captions stay in code, not screen or export. */
    [data-aaf-stock-summary] [data-internal-metadata][hidden],[data-aaf-stock-summary] [data-stock-readiness-slot][hidden]{display:none!important}
    [data-aaf-stock-summary] .ss-overview-actions button:focus-visible,[data-aaf-stock-summary] .ss-card-toggle:focus-visible{outline:3px solid #268fcb;outline-offset:3px}
    [data-aaf-stock-summary].ss-overview-export{padding:24px!important}
    [data-aaf-stock-summary].ss-overview-export .ss-overview-actions,[data-aaf-stock-summary].ss-export .ss-card-toggle{display:none}
    @media(max-width:650px){[data-aaf-stock-summary]:not(.ss-export) .ss-daily-overview .ss-kpis{grid-template-columns:1fr}[data-aaf-stock-summary]:not(.ss-export) .ss-card-detail-content{grid-template-columns:1fr}}
  `;document.head.append(style);
  function showError(message){orderHeader=null;currentSalesGroups=null;orderHeaderError='รอโหลดรายงานเดือนที่ตรวจครบใหม่';latest=null;announceWarehouseChange();if(!root)return;const mailHost=root.querySelector('#stock-mail-prices');if(mailHost){mailHost.hidden=true;mailHost.inert=true;}window.AAFStockHeroToolbar?.fallback(root);const n=root.querySelector('.ss-status')||root;n.textContent=message;n.classList.add('ss-error');root.querySelectorAll('.ss-download,.cash-download,.ss-overview-download').forEach(b=>b.disabled=true);root.querySelector('.ss-sheet')?.remove();root.querySelector('.cash-sheet')?.remove();}
  function announceWarehouseChange(){
    if(typeof document.dispatchEvent==='function'&&typeof window.CustomEvent==='function')document.dispatchEvent(new window.CustomEvent('aaf-warehouse-table-updated'));
  }
  function savedFreeSummary(m){
    const w=m&&currentWarehouse(m),free=w?.free;
    if(!free||!w.stockRevision||!/^\d{4}-\d\d-\d\d$/.test(w.stockReportDate)||[free.quantity.sheet,free.quantity.strip,free.eq25].some(n=>!Number.isFinite(n)||n<0))return null;
    return {reportDate:w.stockReportDate,revision:w.stockRevision,sheet:free.quantity.sheet,strip:free.quantity.strip,equivalent25:free.eq25,planReportDate:w.planReportDate||null};
  }
  let jumpedToCash=false;
  function update(data,calculate){
    if(!root)return;let m=model(data,calculate);m.salesSummary=window.AAFSalesPreview?.getReportSummary?.()||null;
    if(typeof window.AAFSalesPreview?.getExchangeRateStatus==='function')headerExchangeRate=validHeaderFx(window.AAFSalesPreview.getExchangeRateStatus());
    m.headerExchangeRate=headerExchangeRate;m=withSavedCatalog(m,savedStockCatalog,headerExchangeRate);latest=m;root.classList.remove('ss-error');
    // Retain the same native preview node: changing stock revisions must not discard price/note drafts.
    const preview=root.querySelector('#stock-sales-preview-host');
    const orderPreview=root.querySelector('#stock-order-review-host');
    const freeSurface=retainFreeSurface();
    const priceSurface=retainPriceSurface();
    const planningFocus=root.querySelector('[data-production-setting]:focus')?.dataset.productionSetting;
    const focused=orderPreview?.shadowRoot?.activeElement||orderPreview?.querySelector('input:focus,textarea:focus,select:focus')||preview?.shadowRoot?.activeElement;
    const selection=focused&&typeof focused.selectionStart==='number'?{start:focused.selectionStart,end:focused.selectionEnd}:null;
    preview?.remove();orderPreview?.remove();
    window.AAFStockHeroToolbar?.retain(root);
    root.innerHTML=`<div class="ss-tools ss-report-intro"><div><h2>สรุปสต๊อกสำหรับส่งรายงาน</h2><p>รายงานยาวครบทุกแถว • ข้อมูลอ่านอย่างเดียว ไม่เปลี่ยนข้อมูลสต๊อก</p><a href="#stock-cash">ดูสต๊อกและเงิน ↓</a></div><button type="button" class="ss-download" ${exporting?'disabled':''}>ดาวน์โหลดภาพยาว PNG</button></div><p class="ss-status" role="status">ภาพรวมจากข้อมูลส่วนกลางที่โหลดล่าสุด — ใช้เฉพาะค่าที่บันทึกสำเร็จจากหน้าสต๊อก</p>${html(m)}${m.cash?`<div class="ss-tools" style="margin-top:28px"><h2>กล่องสต๊อกและเงิน</h2><button type="button" class="cash-download" ${exporting?'disabled':''}>ดาวน์โหลดกล่องสต๊อกและเงิน PNG</button></div>${window.AAFStockCash.render(m.cash)}`:m.cashError?`<p class="ss-error">ยังแสดงกล่องเงินไม่ได้: ${esc(m.cashError)}</p>`:''}<section id="stock-mail-prices" tabindex="-1" aria-label="สต๊อกจากเมล Aging และราคาประเมิน" data-stock-price-panel-host data-html2canvas-ignore></section>`;
    window.AAFStockHeroToolbar?.restore(root);
    root.querySelector('.ss-download').addEventListener('click',()=>download());root.querySelector('.cash-download')?.addEventListener('click',()=>download('cash'));
    restorePhysicalGrades(root);
    window.AAFSalesPreview?.attach(root.querySelector('#stock-sales-preview-slot'));
    window.AAFOrderReview?.attach(root.querySelector('#stock-order-review-slot'));
    restoreFreeSurface(freeSurface);
    restorePriceSurface(priceSurface);
    syncPriceDrafts();
    if(focused?.isConnected){focused.focus({preventScroll:true});if(selection)focused.setSelectionRange(selection.start,selection.end);}
    if(planningFocus)root.querySelector('[data-production-setting="'+planningFocus+'"]')?.focus({preventScroll:true});
    if(!jumpedToCash&&location.hash==='#stock-cash'&&m.cash){jumpedToCash=true;root.querySelector('#stock-cash').scrollIntoView();}
    announceWarehouseChange();
  }
  async function loadCanvas(){
    if(window.html2canvas)return window.html2canvas;
    if(!canvasLoader)canvasLoader=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';script.crossOrigin='anonymous';script.referrerPolicy='no-referrer';script.onload=()=>window.html2canvas?resolve(window.html2canvas):reject(new Error('โหลดเครื่องมือสร้างภาพไม่สำเร็จ'));script.onerror=()=>{script.remove();canvasLoader=null;reject(new Error('โหลดเครื่องมือสร้างภาพไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง'));};document.head.append(script);});
    return canvasLoader;
  }
  async function download(which='stock'){
    if(!latest||exporting)return;exporting=true;const captured=latest,capturedThickness=new Set(expandedThickness),capturedProduction=new Set(expandedThicknessProduction),capturedPhysicalGrades=new Set(expandedPhysicalGrades),capturedProductionContext={settings:{...productionSettings},productionLoading:latest.productionLoading?JSON.parse(JSON.stringify(latest.productionLoading)):null};let box=null;
    const status=text=>{const p=root.querySelector('.ss-status');if(p)p.textContent=text;};
    root.querySelectorAll('.ss-download,.cash-download,.ss-overview-download').forEach(b=>b.disabled=true);status(which==='overview'?'กำลังสร้างภาพรวม 4 กล่อง…':'กำลังสร้างภาพยาวครบทุกแถว กรุณารอสักครู่…');
    try{
      // Snapshot the rendered content before canvas/fonts yield: header groups,
      // receipt evidence and catalog prices can refresh independently of latest.
      // A report must not mix an older captured warehouse with those later reads.
      const sales04Capture=which==='cash'?null:window.AAFSales04Workspace?.exportSnapshot?.();
      const verifySales04=()=>{if(sales04Capture&&!sales04Capture.valid())throw new Error('ข้อมูลหรือสิทธิ์หน้า 09 เปลี่ยนระหว่างสร้างภาพ กรุณาดาวน์โหลดใหม่');};
      const capturedHTML=which==='cash'?window.AAFStockCash.render(captured.cash):which==='overview'?dailyOverviewHTML(captured):html(captured,capturedThickness,capturedProduction,capturedProductionContext);
      const canvasFn=await loadCanvas();await document.fonts?.ready;
      box=document.createElement('div');box.dataset.aafStockSummary='';box.className='ss-export'+(which==='overview'?' ss-overview-export':'');box.style.cssText='position:absolute;left:-20000px;top:0;width:1440px;box-sizing:border-box;padding:0;background:white;';box.innerHTML=capturedHTML;document.body.append(box);
      for(const card of box.querySelectorAll('[data-stock-card]'))setCardView(card,which!=='overview');
      verifySales04();sales04Capture?.paint(box);
      restorePhysicalGrades(box,capturedPhysicalGrades);
      const sheet=which==='overview'?box:box.querySelector(which==='cash'?'.cash-sheet':'.ss-sheet'),width=Math.ceil(sheet.getBoundingClientRect().width),height=Math.ceil(sheet.getBoundingClientRect().height),scale=Math.min(1.5,30000/height,Math.sqrt(48000000/(width*height)));
      if(scale<0.65)throw new Error('ข้อความยาวเกินขนาดภาพที่อ่านได้ในรูปเดียว กรุณาถ่ายภาพเต็มหน้าผ่านเบราว์เซอร์แทน');
      const canvas=await canvasFn(sheet,{backgroundColor:'#ffffff',scale,width,height,windowWidth:1500,windowHeight:1000,scrollX:0,scrollY:0,logging:false});
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw new Error('เบราว์เซอร์สร้างภาพไม่สำเร็จ');
      verifySales04();const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=(which==='cash'?'AAF_Stock_Cash_':which==='overview'?'AAF_Daily_Overview_':'AAF_Stock_Summary_')+captured.reportDate+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
      status(`${which==='overview'?'ดาวน์โหลดภาพรวม 4 กล่องแล้ว':`ดาวน์โหลดภาพครบ ${captured.rows.length} สเปกแล้ว`} · ข้อมูลบันทึก ${when(captured.updatedAt)}${latest!==captured?' · มีข้อมูลใหม่บนหน้าจอหลังเริ่มสร้างภาพ':''}`);
    }catch(e){status('ยังไม่ได้ดาวน์โหลดภาพ: '+e.message);}finally{box?.remove();exporting=false;root.querySelectorAll('.ss-download,.cash-download,.ss-overview-download').forEach(b=>b.disabled=!latest);}
  }
  window.AAFStockSummary={update,showError,setSalesSummary,setOrderReview,setCurrentMonthSold,invalidateCurrentMonthSold,setLiveSalesCards,setExchangeRate,setSavedStockCatalog,syncPriceDrafts};
  // Pure read-only builders exposed for regression tests and isolated previews.
  window.AAFStockSummary.buildModel=model;window.AAFStockSummary.renderHTML=html;window.AAFStockSummary.renderKpis=kpiHTML;
  window.AAFStockSummary.buildThicknessProduction=thicknessProduction;
  window.AAFStockSummary.buildAllProduction=allProduction;
  window.AAFStockSummary.renderAllProduction=allProductionHTML;
  window.AAFStockSummary.buildProductionDeadlines=productionDeadlines;
  window.AAFStockSummary.renderProductionResults=productionResultsHTML;
  window.AAFStockSummary.soldLoadingBreakdown=soldLoadingBreakdown;
  window.AAFStockSummary.soldSettlementState=soldSettlementState;
  window.AAFStockSummary.exchangeRateDisplay=exchangeRateDisplay;
  window.AAFStockSummary.withSavedCatalog=withSavedCatalog;
  window.AAFStockSummary.renderCardOverview=renderCardOverview;
  window.AAFStockSummary.renderDailyOverview=dailyOverviewHTML;
  window.AAFStockSummary.getSavedFreeSummary=()=>savedFreeSummary(latest);
  window.AAFStockSummary.buildSavedFreeSummary=savedFreeSummary;
  window.AAFStockSummary.buildNativeSizes=sizeBreakdown;
})();


