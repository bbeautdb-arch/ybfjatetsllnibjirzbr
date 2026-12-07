/* Read-only customer attribution for the existing saved-plan shortage.
   Does not allocate, reserve, calculate costs, save, or refresh source data. */
(function(root,factory){
  'use strict';const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.AAFStockProductionCustomers=api;
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number=value=>value.toLocaleString('th-TH',{maximumFractionDigits:2});
  const text=(value,required=false,max=4000)=>typeof value==='string'&&value.length<=max&&(!required||value.trim().length>0);
  const integer=value=>Number.isSafeInteger(value)&&value>=0;
  const revision=value=>integer(value)?String(value):typeof value==='string'&&/^(0|[1-9]\d*)$/.test(value)&&integer(Number(value))?value:null;
  const sha=value=>typeof value==='string'&&/^sha256:[a-f0-9]{64}$/.test(value);
  const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
  const month=value=>typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value);
  const stamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
  function cents(value){
    const amount=Math.round(value*100);
    if(typeof value!=='number'||!Number.isFinite(value)||value<0||!integer(amount)||Math.abs(value*100-amount)>1e-6||value>0&&amount===0)throw Error('invalid quantity');
    return amount;
  }
  function add(a,b){const sum=a+b;if(!integer(sum))throw Error('quantity overflow');return sum;}
  function spec(value){
    const dimension=n=>(typeof n==='number'||typeof n==='string'&&/^\d+(?:\.\d+)?$/.test(n))&&Number.isFinite(Number(n))&&Number(n)>0&&Number(n)<=Number.MAX_SAFE_INTEGER;
    if(!value||![value.w,value.l,value.t].every(dimension)||!text(value.grade,true,100)||value.grade!==value.grade.trim()||value.grade.includes('|')||!['sheet','strip'].includes(value.unit))throw Error('invalid spec');
    const edges=[Number(value.w),Number(value.l)].sort((a,b)=>a-b),t=Number(value.t);
    return {key:[t,value.grade,...edges,value.unit].join('|'),w:edges[0],l:edges[1],t,grade:value.grade,unit:value.unit};
  }
  const unavailable=reason=>({status:'unavailable',available:false,complete:false,reason:reason||'ยังยืนยันลูกค้าของยอดต้องผลิตจากแผนจองชุดนี้ไม่ได้',specs:[],totals:null,warnings:[]});
  function build(model){
    try{
      const raw=model?.savedProductionCustomers,plan=model?.reservationPlan;
      if(raw?.available!==true||raw?.status!=='verified-saved-ledger-only')return unavailable('รอยืนยันลูกค้าตามแผนจองที่บันทึก · ไม่ใช้ยอดขายเดือนอื่นหรือข้อมูลสดมาคาดเดา');
      if(raw.version!==1||raw.sourceIsLive!==false||raw.scope!=='all-saved-months'||raw.readyToOffer!==false||raw.basis!=='current-physical-with-dated-saved-all-month-commitments'||typeof raw.complete!=='boolean')return unavailable();
      if(!date(model.reportDate)||raw.stock?.reportDate!==model.reportDate||!integer(raw.stock?.revision)||revision(raw.stock.revision)!==revision(model.revision)||!sha(plan?.checksum)||!stamp(plan?.capturedAt)||raw.plan?.checksum!==plan.checksum||raw.plan?.capturedAt!==plan.capturedAt||!date(raw.plan?.reportDate)||raw.plan.reportDate>model.reportDate||!month(raw.plan?.month))return unavailable('หลักฐานลูกค้าต่างรุ่นสต๊อกหรือแผนจอง · รอตรวจชุดเดียวกัน');
      if(raw.stock.snapshotChecksum!==null&&!sha(raw.stock.snapshotChecksum))return unavailable();
      if(model.snapshotChecksum!==undefined&&model.snapshotChecksum!==raw.stock.snapshotChecksum)return unavailable('หลักฐานต้นฉบับสต๊อกไม่ตรงกับรายการลูกค้า');
      if(!Array.isArray(model.rows)||!model.rows.length||!Array.isArray(raw.bySpec)||!Array.isArray(raw.warnings)||raw.warnings.some(value=>!text(value)))return unavailable();
      const expected=new Map(),rowKeys=new Set(),totals={sheet:0,strip:0};
      for(const row of model.rows){
        const exact=spec(row);if(!text(row.key,true)||rowKeys.has(row.key))return unavailable('ทะเบียนสเปกซ้ำหรือไม่ครบ · ไม่รวมรายชื่อลูกค้าซ้ำ');rowKeys.add(row.key);
        const shortage=cents(row.reservedProductionQty),physical=cents(row.qty),demand=cents(row.committedQty),allocated=cents(row.reservedInStockQty);
        if(allocated!==Math.min(physical,demand)||add(allocated,shortage)!==demand)return unavailable('ยอดต้องผลิตรายสเปกยังไม่ตรงกับทะเบียนที่บันทึก');
        totals[row.unit]=add(totals[row.unit],shortage);if(!shortage)continue;
        if(!expected.has(exact.key))expected.set(exact.key,{...exact,shortageCents:0,stockRows:[]});
        const group=expected.get(exact.key);group.shortageCents=add(group.shortageCents,shortage);group.stockRows.push({key:row.key,qty:shortage/100});
      }
      if(!raw.totals||['sheet','strip'].some(unit=>cents(raw.totals[unit])!==totals[unit])||raw.bySpec.length!==expected.size)return unavailable('ยอดลูกค้ารวมไม่ตรงกับยอดต้องผลิตที่บันทึก');
      const seen=new Set(),identities=new Set(),orderIds=new Set(),orderProof=new Map(),productProof=new Map(),specs=[];let count=0,missingDocument=0,missingMonth=0;
      for(const group of raw.bySpec){
        const exact=spec({w:group.widthMm,l:group.lengthMm,t:group.thicknessMm,grade:group.grade,unit:group.unit}),bound=expected.get(exact.key);
        if(!bound||group.specKey!==exact.key||seen.has(exact.key)||cents(group.shortage)!==bound.shortageCents||!Array.isArray(group.orders)||!group.orders.length)return unavailable('ยอดลูกค้าไม่ตรงกับขนาด เกรด หรือหน่วยที่ขาด');seen.add(exact.key);
        let sum=0;const orders=[];
        for(const order of group.orders){
          if(!integer(order?.sourceRow)||!integer(order?.itemIndex)||!text(order.customer,true)||!text(order.document)||!text(order.sourceStatus)||!text(order.goodsStatus)||typeof order.splitFromMix!=='boolean'||order.sourceMonth!==null&&!month(order.sourceMonth))return unavailable('ชื่อลูกค้าหรือหลักฐานรายการยังไม่ครบ · รอตรวจ');
          const id=order.sourceRow+':'+order.itemIndex+':'+exact.key,amount=cents(order.shortage);
          if(order.id!==id||identities.has(id)||amount<=0)return unavailable('พบรายการลูกค้าซ้ำหรือยอดไม่ถูกต้อง · ไม่รวมซ้ำ');identities.add(id);
          const commercial=JSON.stringify([order.customer,order.document,order.sourceMonth,order.sourceStatus]);
          if(orderProof.has(order.sourceRow)&&orderProof.get(order.sourceRow)!==commercial)return unavailable('เอกสารเดียวกันมีข้อมูลลูกค้าหรือเดือนขัดกัน · รอตรวจ');orderProof.set(order.sourceRow,commercial);
          const productId=order.sourceRow+':'+order.itemIndex,base=[exact.t,exact.w,exact.l,exact.unit].join('|'),prior=productProof.get(productId);
          if(prior&&(prior.base!==base||!prior.mix||!order.splitFromMix||!['AAA','B'].includes(exact.grade)||!['AAA','B'].includes(prior.grade)||prior.grade===exact.grade))return unavailable('รายการต้นทางเดียวกันระบุสเปกซ้ำหรือขัดกัน · รอตรวจ');
          if(!prior)productProof.set(productId,{base,mix:order.splitFromMix,grade:exact.grade});
          sum=add(sum,amount);orderIds.add(order.sourceRow);count++;
          if(!order.document.trim())missingDocument++;if(!order.sourceMonth)missingMonth++;
          orders.push({id,sourceRow:order.sourceRow,itemIndex:order.itemIndex,customer:order.customer,document:order.document,sourceMonth:order.sourceMonth,shortage:amount/100,splitFromMix:order.splitFromMix});
        }
        if(sum!==bound.shortageCents)return unavailable('รวมยอดลูกค้าของสเปกนี้ไม่ตรงกับยอดต้องผลิต');
        specs.push({...exact,shortage:bound.shortageCents/100,stockRows:bound.stockRows.map(row=>({...row})),orders});
      }
      if(seen.size!==expected.size||raw.orderCount!==orderIds.size||raw.attributionCount!==count)return unavailable('จำนวนเอกสารหรือรายการลูกค้าครอบคลุมไม่ครบ · รอตรวจ');
      if(raw.complete&&(missingDocument||missingMonth))return unavailable('ป้ายข้อมูลครบขัดกับเอกสารหรือเดือนที่ยังไม่ระบุ');
      return {status:'verified-saved-ledger-only',available:true,complete:raw.complete&&!missingDocument&&!missingMonth,reportDate:model.reportDate,revision:revision(model.revision),plan:{reportDate:raw.plan.reportDate,month:raw.plan.month,checksum:plan.checksum,capturedAt:plan.capturedAt},specs,totals:{sheet:totals.sheet/100,strip:totals.strip/100},orderCount:orderIds.size,attributionCount:count,warnings:raw.warnings.slice()};
    }catch{return unavailable('ข้อมูลลูกค้าหรือยอดรายสเปกยังตรวจไม่ครบ · ไม่เติมชื่อหรือยอดเป็นศูนย์');}
  }
  const pending=reason=>`<div class="ss-production-customers ss-production-customers-pending" role="status">${esc(reason||'รอยืนยันลูกค้าของสเปกนี้จากแผนจองที่บันทึก')}</div>`;
  function renderSpec(view,value){
    try{
      if(!view?.available)return pending(view?.reason);
      const exact=spec(value),group=view.specs?.find(row=>row.key===exact.key);if(!group)return pending();
      const amount=cents(value.qty),row=value.key?group.stockRows.find(item=>item.key===value.key):null;
      if(value.key?(!row||cents(row.qty)!==amount):cents(group.shortage)!==amount)return pending('ยอดแสดงรายขนาดต่างจากฐานลูกค้า · รอตรวจ ไม่แสดงซ้ำ');
      if(row&&group.stockRows.length>1&&row.key!==group.stockRows[0].key)return `<div class="ss-production-customers ss-production-customers-reference">รายชื่อลูกค้าแสดงใต้สเปกเดียวกันแถวแรก · รวม ${number(group.shortage)} ${group.unit==='sheet'?'แผ่น':'ชิ้นไม้แถบ'}</div>`;
      const unit=group.unit==='sheet'?'แผ่น':'ชิ้นไม้แถบ',combined=group.stockRows.length>1?` · รวม ${group.stockRows.length} แถวทะเบียนสเปกเดียวกัน ${number(group.shortage)} ${unit}`:'';
      return `<div class="ss-production-customers" data-production-customer-spec="${esc(group.key)}"><small class="ss-production-customers-basis">ลูกค้าตามแผนจองเดิมรวมทุกเดือน${combined} · ไม่ใช่สถานะขายสด</small><ul>${group.orders.map(order=>`<li><span><b>${esc(order.customer)}</b><small>${esc(order.document.trim()||'รอเลข QT / เอกสาร')} · ${order.sourceMonth?'เดือนต้นทาง '+esc(order.sourceMonth):'รอเดือนต้นทาง'}${order.splitFromMix?' · ส่วนแบ่งเกรด MIX ตามแผน':''}</small></span><b>${number(order.shortage)} ${unit}</b></li>`).join('')}</ul>${!view.complete?'<small class="ss-production-customers-pending">ข้อมูลเอกสาร/เดือนบางส่วนยังรอยืนยัน · ยอดขาดคงตามแผนที่บันทึก</small>':''}</div>`;
    }catch{return pending();}
  }
  return {build,renderSpec};
});
