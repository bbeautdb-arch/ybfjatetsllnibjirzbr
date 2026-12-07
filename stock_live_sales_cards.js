/* Read-only current-month Page09 presentation. No warehouse calculations,
   source writes, credentials, storage or DOM-derived business data. */
(function(root,factory){
  'use strict';const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AAFStockLiveSalesCards=api;
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const SCHEMA='aaf-sales-current-stock-cards-v1';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const valid=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
  const count=value=>Number.isSafeInteger(value)&&value>=0;
  // The existing stock summary serializes revision as text; the authenticated
  // sales projection retains its numeric revision. Compare the same safe ID,
  // without accepting empty/coerced/fractional values as a stock revision.
  const revisionId=value=>count(value)?String(value):typeof value==='string'&&/^(0|[1-9]\d*)$/.test(value)&&count(Number(value))?value:null;
  const n=value=>valid(value)?value.toLocaleString('th-TH',{maximumFractionDigits:2}):'—';
  const currentMonth=now=>new Date(Number(now)+7*3600000).toISOString().slice(0,7);
  const label=month=>new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',month:'long',year:'numeric'}).format(new Date(month+'-01T00:00:00+07:00'));
  const clone=value=>JSON.parse(JSON.stringify(value));
  const pending=(reason,now)=>({schemaVersion:SCHEMA,available:false,complete:false,month:currentMonth(now),reason:reason||'รอข้อมูลสดหน้า 09 เดือนปัจจุบันจากหน้าประชุมขาย'});
  const close=(a,b)=>valid(a)&&valid(b)&&Math.abs(a-b)<=Math.max(1e-7,Math.abs(b)*1e-10);
  function validate(value,warehouse,now=Date.now()){
    try{
      const month=currentMonth(now),source=value?.proof?.source,stock=value?.proof?.stock;
      if(value?.schemaVersion!==SCHEMA||value.available!==true)return pending(typeof value?.reason==='string'?value.reason:undefined,now);
      if(value.month!==month||source?.month!==month||source.mode!=='live'||source.connectorVerified!==true||
        !Number.isFinite(Date.parse(source.capturedAt||''))||Date.parse(source.capturedAt)>Number(now)||currentMonth(Date.parse(source.capturedAt))!==month||
        !(typeof source.checksum==='string'&&source.checksum||source.checksum===null&&/^derived-fnv1a32-[a-f0-9]{8}$/.test(value.proof.projectionChecksum||'')&&value.proof.checksumBasis==='derived-whitelisted-current-month-projection-not-native-source-checksum'))
        return pending('ข้อมูลขายยังไม่ยืนยันว่าเป็นเดือนปัจจุบัน · ไม่ใช้เดือนที่เลือกย้อนหลังแทน',now);
      if(!warehouse||!stock||!count(stock.revision)||stock.reportDate!==warehouse.stockReportDate||revisionId(stock.revision)!==revisionId(warehouse.stockRevision))
        return pending('ฐานสต๊อกของหน้าประชุมกับหน้าสต๊อกไม่ตรงกัน · รออ่านฐานเดียวกันโดยไม่เปลี่ยนยอดคลัง',now);
      const check=(group,categories)=>{
        if(!Array.isArray(group?.rows)||!group.summary)return false;
        const ids=new Set(),orders=new Set(),items=new Set(),customers=new Set();let sheets=0,strips=0,eq=0,sheetEq=0,stripEq=0,qMissing=0,uMissing=0,eMissing=0;
        for(const row of group.rows){
          if(typeof row?.id!=='string'||!row.id||ids.has(row.id)||!categories.includes(row.category)||typeof row.orderId!=='string'||!row.orderId)return false;
          ids.add(row.id);orders.add(row.orderId);if(row.originalId)items.add(row.originalId);if(row.primaryCustomer)customers.add(row.primaryCustomer);
          if(!valid(row.quantity))qMissing++;else if(row.unit==='sheet')sheets+=row.quantity;else if(row.unit==='strip')strips+=row.quantity;
          if(!['sheet','strip'].includes(row.unit))uMissing++;
          if(!valid(row.equivalent25))eMissing++;else{eq+=row.equivalent25;if(row.unit==='sheet')sheetEq+=row.equivalent25;if(row.unit==='strip')stripEq+=row.equivalent25;}
          if(valid(row.equivalent25)&&(![row.widthMm,row.lengthMm,row.thicknessMm].every(v=>valid(v)&&v>0)||!valid(row.quantity)||!close(row.equivalent25,row.quantity*row.widthMm*row.lengthMm*row.thicknessMm/(1220*2440*2.5))))return false;
        }
        const s=group.summary;
        return close(s.sheets,sheets)&&close(s.strips,strips)&&close(s.equivalent25,eq)&&close(s.sheetEquivalent25,sheetEq)&&close(s.stripEquivalent25,stripEq)&&
          s.orders===orders.size&&s.originalItems===items.size&&s.quantityMissing===qMissing&&s.unitMissing===uMissing&&s.equivalentMissing===eMissing;
      };
      const confirmed=value.groups?.confirmed,negotiation=value.groups?.negotiation;
      if(!check(confirmed,['loaded','waiting','confirmed'])||!check(negotiation,['negotiation'])||negotiation.rows.some(row=>row.sourceForecast===true||row.sourceCategory==='forecast'||row.sourceRef?.collection==='forecastLines')||
        !check(confirmed.loaded,['loaded'])||!check(confirmed.pending,['waiting','confirmed'])||!check(confirmed.vessel,['waiting'])||!check(confirmed.pi,['confirmed']))
        return pending('ยอดรวมกับรายการขายในชุดเดียวกันยังตรวจไม่ตรง · ไม่ใช้ยอดเก่าแทน',now);
      const ids=rows=>rows.map(r=>r.id).sort().join('|');
      if(ids(confirmed.rows)!==ids([...confirmed.loaded.rows,...confirmed.pending.rows])||ids(confirmed.pending.rows)!==ids([...confirmed.vessel.rows,...confirmed.pi.rows]))return pending('รายการโหลดแล้ว/รอโหลดแบ่งไม่ครบชุด · รอตรวจ',now);
      if(confirmed.rows.some(row=>negotiation.rows.some(other=>other.id===row.id)))return pending('รายการขายยืนยันกับเจรจาซ้ำกัน · รอตรวจ',now);
      return clone(value);
    }catch{return pending('ข้อมูลขายสดยังตรวจไม่ครบ · ไม่ใช้ยอดเก่าหรือศูนย์แทน',now);}
  }
  const line=(title,value,warning=false)=>`<div class="ss-overview-line${warning?' ss-overview-warning':''}"><span>${esc(title)}</span><b>${value}</b></div>`;
  const quantities=s=>`${s?.quantityMissing||s?.unitMissing?'ส่วนที่ทราบ ':''}${n(s?.sheets)} แผ่น${s?.strips?` + ไม้แถบ ${n(s.strips)} ชิ้น`:''}`;
  function native(bucket){
    if(!bucket)return '—';
    const values=['USD','THB'].filter(currency=>valid(bucket[currency])&&(bucket[currency]>0||bucket.amountCounts?.[currency]>0));
    return values.length?values.map(currency=>`${currency} ${n(bucket[currency])}`).join(' + '):bucket.missing>0?'รอตรวจยอด':valid(bucket.USD)&&valid(bucket.THB)?'0':'—';
  }
  function equivalent(s){
    return line(`เทียบ 4×8 หนา 2.5 มม. · ${s?.equivalentMissing?'ส่วนที่ทราบ':'รวม'}`,`${n(s?.equivalent25)} แผ่นเทียบ`)+
      line('จากแผ่น + ไม้แถบ',`${n(s?.sheetEquivalent25)} + ${n(s?.stripEquivalent25)}`);
  }
  function financeHTML(group){
    const f=group?.finance;if(!f)return '<small class="ss-overview-warning">รอสถานะการเงินจากชุดหน้า 09 เดียวกัน</small>';
    const schedule=f.outstanding?.schedule,issues=Array.isArray(f.pendingDocuments)?f.pendingDocuments:[];
    return `<div class="ss-overview-value ss-sales-money-summary"><span>${group.id==='negotiation'?'สถานะตามต้นทาง · โอกาสขาย ไม่ใช่ลูกหนี้':'เงินตามสถานะหน้า 09 · ไม่ใช่รายการเดินบัญชี'}</span>`+
      line('มูลค่าใบขาย',esc(native(group.summary?.money)))+line('รับแล้ว',esc(native(f.received)))+line('รอรับอีก',esc(native(f.outstanding)))+
      line('ได้ LC แล้ว · ยังไม่ใช่เงินสด',esc(native(f.lc?.received)))+
      `<details data-live-sales-detail="${esc(group.id)}-money"><summary>ดูเดือนที่รอรับ / รายการรอตรวจ</summary>`+
      line('รอรับในเดือนนี้',esc(native(schedule?.thisMonth)))+line('รอรับเดือนอื่น',esc(native(schedule?.otherMonths)))+line('ยังไม่ทราบเดือนรับ',esc(native(schedule?.unknownMonth)),(schedule?.unknownMonth?.orders||0)>0)+
      (issues.length?`<small class="ss-overview-warning">${n(issues.length)} ใบมีข้อมูลที่ต้องตรวจ · แสดงเฉพาะยอดที่ยืนยันได้</small><ul>${issues.map(item=>`<li>${esc(item.document||item.orderId||'ไม่ระบุใบ')} ${esc(item.customer||'')}${Array.isArray(item.issues)?`<small>${esc(item.issues.map(issue=>issue.message).join(' · '))}</small>`:''}</li>`).join('')}</ul>`:'')+'</details></div>';
  }
  function rowsHTML(group){
    const rows=group.rows||[],byThickness=new Map();
    for(const row of rows){const key=valid(row.thicknessMm)?String(row.thicknessMm):'unknown';if(!byThickness.has(key))byThickness.set(key,[]);byThickness.get(key).push(row);}
    return `<details data-live-sales-detail="${esc(group.id)}-rows"><summary>ดูความหนา / ลูกค้า / ใบขาย · ${n(group.summary?.originalItems)} รายการ</summary>${[...byThickness].sort(([a],[b])=>Number(a)-Number(b)).map(([key,items])=>`<details data-live-sales-detail="${esc(group.id)}-thickness-${esc(key)}"><summary>${key==='unknown'?'รอความหนา':`${esc(key)} มม.`} · ${n(new Set(items.map(r=>r.orderId)).size)} ใบ</summary><div class="ss-live-sales-items">${items.map(row=>`<div class="ss-live-sales-item"><strong>${esc(row.document||'ยังไม่เปิด PI')} ${row.invoice?`· ${esc(row.invoice)}`:''}</strong><span>${esc(row.primaryCustomer||row.customer||'รอลูกค้า')}</span><span>${n(row.widthMm)} × ${n(row.lengthMm)} มม. · ${esc(row.grade||'รอเกรด')} · ${n(row.quantity)} ${row.unit==='strip'?'ชิ้นไม้แถบ':row.unit==='sheet'?'แผ่น':'รอหน่วย'}</span><small>${esc(row.goodsStatus||'รอสถานะ')} · เทียบ 2.5 ${n(row.equivalent25)}${row.mixed?' · สัดส่วน MIX ตามแบบจำลอง ไม่ใช่ผลคัดจริง':''}</small></div>`).join('')}</div></details>`).join('')}</details>`;
  }
  function renderCard(id,value,expanded=new Set(),warehouse,now=Date.now()){
    if(!['sold','reserved'].includes(id))return '';
    const v=validate(value,warehouse,now),isSold=id==='sold',title=isSold?'ขายแล้วเดือนนี้ · ยืนยันแล้ว':'เจรจา · ยังไม่ยืนยันขาย';
    const attrs=`data-stock-card="${id}" data-current-sales-group="${isSold?'confirmed':'negotiation'}" data-live-sales-card="v1" data-order-header-month="${esc(v.month)}"`;
    if(!v.available)return `<div class="ss-kpi ss-kpi-${id}" ${attrs}><h3>${title}</h3><p role="status">${esc(v.reason)}</p><small>ไม่ใช้ยอดเก่าหรือเดือนอื่นแทน · สต๊อกเดิมไม่เปลี่ยน</small></div>`;
    const group=v.groups[isSold?'confirmed':'negotiation'],s=group.summary,open=expanded.has(id);
    const scope=isSold?'โหลดแล้ว + มีเรือแล้ว + เปิด PI แล้ว':'ยังไม่รวมเป็นยอดขายยืนยันหรือยอดกันสต๊อก';
    const subsets=isSold?line('โหลดแล้ว',quantities(group.loaded.summary))+line('ยังไม่โหลด · มีเรือ + PI',quantities(group.pending.summary))+`<details data-live-sales-detail="confirmed-subsets"><summary>แยกมีเรือ / เปิด PI</summary>${line('มีเรือแล้ว',quantities(group.vessel.summary))}${line('เปิด PI แล้ว',quantities(group.pi.summary))}</details>`:'';
    const unknownSheet=group.rows.some(row=>row.unit==='sheet'&&!valid(row.quantity)||!['sheet','strip'].includes(row.unit)),knownSheet=group.rows.some(row=>row.unit==='sheet'&&valid(row.quantity));
    const quantityWarning=s.quantityMissing||s.unitMissing?`<small class="ss-overview-warning">ส่วนที่ทราบ · รอจำนวน ${n(s.quantityMissing)} รายการ / รอหน่วย ${n(s.unitMissing)} รายการ</small>`:'';
    const content=`<div class="ss-card-overview"><h3>${title}</h3><small>${esc(label(v.month))} · ${scope}</small><div class="ss-overview-quantity"><strong>${n(unknownSheet&&!knownSheet?null:s.sheets)}</strong><span>แผ่น</span>${s.strips?`<small>ไม้แถบ ${n(s.strips)} ชิ้น</small>`:''}${quantityWarning}</div><div class="ss-overview-breakdown">${equivalent(s)}${line('ใบขาย / ลูกค้า / รายการสินค้า',`${n(s.orders)} / ${n(s.customers)} / ${n(s.originalItems)}`)}${subsets}</div>${financeHTML({...group,id:isSold?'confirmed':'negotiation'})}${!v.complete||s.quantityMissing||s.unitMissing||s.equivalentMissing?'<small class="ss-overview-warning">ข้อมูลบางส่วน · รวมเฉพาะรายการและยอดที่ตรวจได้</small>':''}<small>หน้า 09 สด · ${esc(new Date(v.proof.source.capturedAt).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}))}</small></div>`;
    return `<div class="ss-kpi ss-kpi-${id}" ${attrs} data-source-checksum="${esc(v.proof.source.checksum)}" data-source-captured-at="${esc(v.proof.source.capturedAt)}"><div class="ss-card-overview-wrap"${open?' hidden':''}>${content}</div><button type="button" class="ss-card-toggle" data-stock-card-toggle="${id}" aria-expanded="${open}" aria-controls="ss-card-details-${id}" data-html2canvas-ignore>${open?'ซ่อน':'ดู'}รายละเอียด · ${title}</button><div class="ss-card-detail-content" id="ss-card-details-${id}"${open?'':' hidden'}>${content}${rowsHTML({...group,id:isSold?'confirmed':'negotiation'})}</div></div>`;
  }
  return {validate,renderCard,currentMonth};
});
