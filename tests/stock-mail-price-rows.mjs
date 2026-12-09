import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {build, renderCells} = createRequire(import.meta.url)('../stock_mail_price_rows.js');

// Artificial quantities and mail identities only. Stock DTO intentionally
// arrives in catalog order, with a transferred row and a physical correction.
const gradeTotals = {AV:0, AAA:0, A:0, B:0, F:0, REJ:0, C:0, UN:0, CTS:0};
function line(w,l,t,grade,unit,baseQty,mailRowIndex,extra={}) {
  return {key:'w'+w+'_l'+l+'_t'+t+'_g'+grade, w:String(w),l:String(l),t:String(t),grade,unit,
    rawSource:true,presentInReport:true,retained:false,rawSku:'example-'+mailRowIndex,baseQty,mailRowIndex,qty:baseQty, ...extra};
}
const lines = [
  line(1220,2440,2,'AAA','sheet',7,3,{qty:101}),
  line(24,1000,3,'B','strip',23,0),
  line(2440,1220,2,'AAA','sheet',2,2),
  line(1200,2400,2,'AAA','sheet',0,4),
  line(760,1500,2,'A','sheet',11,1,{qty:0,movedTo:'other'}),
  line(950,1700,3,'A','sheet',77,5,{rawSource:false,presentInReport:false,retained:false,qty:54}),
  line(850,1600,2,'F','sheet',66,6,{rawSource:false,presentInReport:false,retained:true})
];
const stock = {ok:true,revision:3,report:{reportDate:'2024-02-29',source:{type:'outlook-auto-mail'},
  sourceRowCount:5,expectedTotal:43,expectedGradeTotals:{...gradeTotals,AAA:9,A:11,B:23}},rows:lines};
const original = structuredClone(stock);
const a = build(stock);
assert.deepEqual(stock, original);
assert.equal(a.status,'ready'); assert.equal(a.complete,true); assert.equal(a.rows.length,5);
assert.deepEqual(a.rows.map(x=>[x.t,x.ordinal,x.qty]), [[2,1,11],[2,2,2],[2,3,7],[2,4,0],[3,0,23]]);
assert.deepEqual(a.rows.map(x=>x.key),[lines[4].key,lines[2].key,lines[0].key,lines[3].key,lines[1].key]);
assert(a.rows.every(x=>x.canPrice)); assert.equal(a.rows[1].priceKey,a.rows[2].priceKey);
assert.notEqual(a.rows[2].priceKey,a.rows[3].priceKey); // allocation aliases stay distinct in pricing
assert.equal(a.rows[4].priceKey,'3|B|24|1000|strip');
assert.equal(new Set(a.rows.map(r=>r.id)).size,5);
assert.equal((renderCells(a.rows[0]).match(/<td>/g)||[]).length,4);
assert.match(renderCells(a.rows[3]), /0 แผ่น/); assert.match(renderCells(a.rows[4]), /23 ชิ้น/);
assert.doesNotMatch(renderCells({...a.rows[0],grade:'<img>',t:'<img>'}), /<img>/);
for(const change of [s=>s.report.source.type='manual-excel',s=>s.report.reportDate='2023-02-29',s=>s.revision=null,
  s=>s.ok=false, s=>s.rows=[]]) {
  const s=structuredClone(stock); change(s); assert.equal(build(s).status,'unavailable'); assert.deepEqual(build(s).rows,[]);
}
for(const change of [s=>delete s.rows[0].mailRowIndex,s=>s.rows[0].mailRowIndex=4,s=>s.rows[0].mailRowIndex=11]) {
  const s=structuredClone(stock); change(s); const x=build(s); assert.equal(x.status,'partial'); assert.match(x.reason,/ลำดับ/);
  assert.equal(x.rows.length,5);
}
for(const change of [s=>s.rows[0].baseQty=null,s=>s.rows[0].baseQty='',s=>delete s.rows[0].baseQty]){
  const s=structuredClone(stock); change(s); const x=build(s); assert.equal(x.status,'partial');
  const unknown=x.rows.find(r=>r.ordinal===3); assert.equal(unknown.qty,null); assert.equal(unknown.canPrice,false);
  assert.match(renderCells(unknown),/— แผ่น/);
}
for(const change of [s=>s.rows[3].w=true,s=>s.rows[3].t=' ',s=>s.rows[3].unit='sheet + strip',s=>s.rows[3].grade='?<',
  s=>s.rows[3].key=lines[0].key]){
  const s=structuredClone(stock);change(s);const x=build(s);assert.equal(x.status,'partial');
  const suspect=x.rows.find(r=>r.ordinal===4);assert.equal(suspect.canPrice,false);assert.equal(suspect.priceKey,null);
}
const duplicate=structuredClone(stock); duplicate.rows.push({...duplicate.rows[0],mailRowIndex:5});
const dup=build(duplicate); assert.equal(dup.status,'partial');
assert(dup.rows.filter(x=>x.w===1220&&x.l===2440).every(x=>x.priceKey===null && !x.canPrice));
for(const change of [s=>s.report.expectedGradeTotals.A=0,s=>s.report.expectedTotal=22,
  s=>s.rows[0].presentInReport=false,s=>s.rows[0].retained=true,s=>s.report.sourceRowCount=6]){
  const s=structuredClone(stock);change(s);assert.equal(build(s).status,'partial');
}
const merged=structuredClone(stock); merged.report.sourceRowCount++; merged.rows[0].rawSku='example-a, example-b';
const m=build(merged); assert.equal(m.status,'partial');assert.match(m.reason,/ถูกรวม/);
assert.equal(m.rows.find(x=>x.ordinal===3).qty,null);assert.equal(m.rows.find(x=>x.ordinal===3).canPrice,false);
console.log('Aging mail source order, quantities, native dimensions, coverage and exact price identity: OK');
