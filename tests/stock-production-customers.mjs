import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url),api=require('../stock_production_customers.js');
const copy=value=>structuredClone(value),checksum='sha256:'+'a'.repeat(64),snapshotChecksum='sha256:'+'b'.repeat(64);
const canonical=r=>[Number(r.t),r.grade,...[Number(r.w),Number(r.l)].sort((a,b)=>a-b),r.unit].join('|');
const stockRow=(key,w=1220,l=2440,t=2.5,grade='AAA',unit='sheet',shortage=50)=>({key,w,l,t,grade,unit,qty:10,committedQty:10+shortage,reservedInStockQty:10,reservedProductionQty:shortage});
function fixture(rows=[stockRow('sheet-a')]){
  const bySpec=new Map();for(const r of rows){if(!r.reservedProductionQty)continue;const specKey=canonical(r),edges=[Number(r.w),Number(r.l)].sort((a,b)=>a-b);if(!bySpec.has(specKey))bySpec.set(specKey,{specKey,widthMm:edges[0],lengthMm:edges[1],thicknessMm:Number(r.t),grade:r.grade,unit:r.unit,shortage:0,orders:[]});bySpec.get(specKey).shortage+=r.reservedProductionQty;}
  let index=0;for(const group of bySpec.values()){const sourceRow=index++;group.orders.push({id:`${sourceRow}:0:${group.specKey}`,sourceRow,itemIndex:0,customer:`Synthetic Customer ${sourceRow}`,document:`QT-TEST-${sourceRow}`,sourceMonth:'2030-01',sourceStatus:'confirmed',goodsStatus:'รอผลิต',splitFromMix:false,shortage:group.shortage});}
  return {reportDate:'2030-01-10',revision:'7',reservationPlan:{checksum,capturedAt:'2030-01-09T02:00:00Z'},rows,
    savedProductionCustomers:{version:1,status:'verified-saved-ledger-only',available:true,complete:true,sourceIsLive:false,scope:'all-saved-months',readyToOffer:false,basis:'current-physical-with-dated-saved-all-month-commitments',stock:{reportDate:'2030-01-10',revision:7,snapshotChecksum},plan:{reportDate:'2030-01-09',month:'2030-01',checksum,capturedAt:'2030-01-09T02:00:00Z'},totals:{sheet:rows.filter(r=>r.unit==='sheet').reduce((sum,r)=>sum+r.reservedProductionQty,0),strip:rows.filter(r=>r.unit==='strip').reduce((sum,r)=>sum+r.reservedProductionQty,0)},bySpec:[...bySpec.values()],orderCount:index,attributionCount:index,warnings:['Synthetic saved ledger, not live source']}};
}
const display=r=>({key:r.key,w:r.w,l:r.l,t:r.t,grade:r.grade,unit:r.unit,qty:r.reservedProductionQty});

test('binds original dated saved plan to current stock identity without claiming live sales',()=>{
  const m=fixture(),out=api.build(m);assert.equal(out.available,true);assert.equal(out.complete,true);assert.equal(out.status,'verified-saved-ledger-only');
  assert.equal(out.plan.reportDate,'2030-01-09');assert.equal(out.reportDate,'2030-01-10');assert.deepEqual(out.totals,{sheet:50,strip:0});
  const html=api.renderSpec(out,display(m.rows[0]));assert.match(html,/Synthetic Customer 0/);assert.match(html,/QT-TEST-0/);assert.match(html,/เดือนต้นทาง 2030-01/);assert.match(html,/50 แผ่น/);assert.match(html,/ไม่ใช่สถานะขายสด/);
});

test('wrong report date, revision, checksum, capture or snapshot identity fails closed',()=>{
  for(const mutate of [m=>m.reportDate='2030-01-11',m=>m.revision='8',m=>m.revision='',m=>m.reservationPlan.checksum='sha256:'+'c'.repeat(64),m=>m.reservationPlan.capturedAt='2030-01-09T03:00:00Z',m=>m.snapshotChecksum='sha256:'+'d'.repeat(64),m=>m.savedProductionCustomers.plan.reportDate='2030-01-11',m=>m.savedProductionCustomers.stock.snapshotChecksum='invalid']){
    const m=fixture();mutate(m);const out=api.build(m);assert.equal(out.available,false,String(mutate));assert.match(api.renderSpec(out,display(m.rows[0])),/ss-production-customers-pending/);
  }
  const same=fixture();same.snapshotChecksum=snapshotChecksum;assert.equal(api.build(same).available,true);
});

test('only exact reversed dimensions match; allocation-only 1200×2400 does not become 1220×2440 attribution',()=>{
  const m=fixture();[m.rows[0].w,m.rows[0].l]=[2440,1220];assert.equal(api.build(m).available,true);
  assert.match(api.renderSpec(api.build(m),display(m.rows[0])),/Synthetic Customer/);
  const alias=fixture();alias.rows[0].w=1200;alias.rows[0].l=2400;assert.equal(api.build(alias).available,false);
  for(const mutate of [r=>r.t=3,r=>r.grade='B',r=>r.unit='strip']){const changed=fixture();mutate(changed.rows[0]);assert.equal(api.build(changed).available,false);}
});

test('all exact specs, B/F grades, fractional sheets and strips remain separate and conserved',()=>{
  const m=fixture([stockRow('a',1220,2440,2.5,'AAA','sheet',10.25),stockRow('b',1220,2440,2.5,'B','sheet',1.75),stockRow('f',1200,2400,3,'F','sheet',5),stockRow('strip',30,2000,3,'AAA','strip',240)]),out=api.build(m);
  assert.equal(out.available,true);assert.deepEqual(out.totals,{sheet:17,strip:240});assert.equal(out.specs.length,4);
  assert.match(api.renderSpec(out,display(m.rows[1])),/1\.75 แผ่น/);assert.match(api.renderSpec(out,display(m.rows[2])),/5 แผ่น/);assert.match(api.renderSpec(out,display(m.rows[3])),/240 ชิ้นไม้แถบ/);
});

test('spec/order sums, coverage and counts cannot drift from the existing saved shortages',()=>{
  for(const mutate of [m=>m.savedProductionCustomers.totals.sheet++,m=>m.savedProductionCustomers.bySpec[0].shortage++,m=>m.savedProductionCustomers.bySpec[0].orders[0].shortage--,m=>m.savedProductionCustomers.bySpec=[],m=>m.savedProductionCustomers.orderCount++,m=>m.savedProductionCustomers.attributionCount++,m=>m.rows[0].reservedInStockQty=9,m=>m.rows[0].reservedProductionQty=50.001,m=>m.savedProductionCustomers.bySpec[0].specKey='2.5|AAA|1200|2400|sheet']){
    const m=fixture();mutate(m);assert.equal(api.build(m).available,false,String(mutate));
  }
});

test('duplicate stock keys, duplicate specs and duplicate native attribution IDs are rejected',()=>{
  for(const mutate of [m=>m.rows.push(copy(m.rows[0])),m=>m.savedProductionCustomers.bySpec.push(copy(m.savedProductionCustomers.bySpec[0])),m=>{const group=m.savedProductionCustomers.bySpec[0];group.orders[0].shortage=25;group.orders.push(copy(group.orders[0]));m.savedProductionCustomers.attributionCount=2;},m=>m.savedProductionCustomers.bySpec[0].orders[0].id='incorrect']){
    const m=fixture();mutate(m);assert.equal(api.build(m).available,false,String(mutate));
  }
});

test('original same-item MIX split may attribute AAA/B once each without inventing another order',()=>{
  const m=fixture([stockRow('mix-aaa',1220,2440,2.5,'AAA','sheet',85),stockRow('mix-b',1220,2440,2.5,'B','sheet',15)]),raw=m.savedProductionCustomers;
  for(const group of raw.bySpec)Object.assign(group.orders[0],{id:`0:0:${group.specKey}`,sourceRow:0,itemIndex:0,customer:'Synthetic mixed buyer',document:'QT-MIX',splitFromMix:true});raw.orderCount=1;
  const out=api.build(m);assert.equal(out.available,true);assert.equal(out.orderCount,1);assert.equal(out.attributionCount,2);
  assert.match(api.renderSpec(out,display(m.rows[0])),/85 แผ่น/);assert.match(api.renderSpec(out,display(m.rows[1])),/15 แผ่น/);assert.match(api.renderSpec(out,display(m.rows[1])),/ส่วนแบ่งเกรด MIX/);
  raw.bySpec[1].orders[0].splitFromMix=false;assert.equal(api.build(m).available,false);
});

test('same source item cannot masquerade as a second different-sized item or different customer',()=>{
  const m=fixture([stockRow('a'),stockRow('b',1220,2000,2.5,'AAA','sheet',5)]),raw=m.savedProductionCustomers;
  for(const group of raw.bySpec)Object.assign(group.orders[0],{id:`0:0:${group.specKey}`,sourceRow:0,itemIndex:0,customer:'Synthetic buyer',document:'QT-SAME'});raw.orderCount=1;
  assert.equal(api.build(m).available,false);
  raw.bySpec[1].orders[0].itemIndex=1;raw.bySpec[1].orders[0].id=`0:1:${raw.bySpec[1].specKey}`;assert.equal(api.build(m).available,true);
  raw.bySpec[1].orders[0].customer='Conflicting synthetic buyer';assert.equal(api.build(m).available,false);
});

test('missing QT or source month stays explicitly partial; blank customer is never accepted',()=>{
  const m=fixture(),raw=m.savedProductionCustomers;raw.complete=false;raw.bySpec[0].orders[0].document='';raw.bySpec[0].orders[0].sourceMonth=null;
  const out=api.build(m);assert.equal(out.available,true);assert.equal(out.complete,false);const html=api.renderSpec(out,display(m.rows[0]));assert.match(html,/รอเลข QT \/ เอกสาร/);assert.match(html,/รอเดือนต้นทาง/);assert.match(html,/ข้อมูลเอกสาร\/เดือนบางส่วน/);
  raw.complete=true;assert.equal(api.build(m).available,false);raw.complete=false;
  raw.bySpec[0].orders[0].customer='   ';assert.equal(api.build(m).available,false);
});

test('source text is escaped, never used as executable markup or links',()=>{
  const m=fixture(),order=m.savedProductionCustomers.bySpec[0].orders[0];order.customer='<img src=x onerror="alert(1)"> & Buyer';order.document='<script>bad()</script>';
  const html=api.renderSpec(api.build(m),display(m.rows[0]));assert.match(html,/&lt;img/);assert.match(html,/&quot;alert\(1\)&quot;/);assert.match(html,/&amp; Buyer/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<img|<script|<a\b/);
});

test('reversed duplicate warehouse rows show one combined customer list and an explicit second-row reference',()=>{
  const m=fixture([stockRow('first',1220,2440,2.5,'AAA','sheet',20),stockRow('second',2440,1220,2.5,'AAA','sheet',30)]),out=api.build(m);
  assert.equal(out.available,true);assert.equal(out.specs.length,1);const first=api.renderSpec(out,display(m.rows[0])),second=api.renderSpec(out,display(m.rows[1]));
  assert.match(first,/รวม 2 แถวทะเบียนสเปกเดียวกัน 50 แผ่น/);assert.match(first,/Synthetic Customer 0/);assert.doesNotMatch(second,/Synthetic Customer 0/);assert.match(second,/แถวแรก/);
  assert.match(api.renderSpec(out,{w:1220,l:2440,t:2.5,grade:'AAA',unit:'sheet',qty:50}),/Synthetic Customer/);
  assert.doesNotMatch(api.renderSpec(out,{w:1220,l:2440,t:2.5,grade:'AAA',unit:'sheet',qty:20}),/Synthetic Customer/);
});

test('unavailable attribution leaves actual shortage unchanged and never displays invented zero or customer',()=>{
  const m=fixture(),before=copy(m);m.savedProductionCustomers={available:false,status:'unavailable',warnings:['Synthetic source pending']};
  const out=api.build(m),html=api.renderSpec(out,display(m.rows[0]));assert.equal(out.available,false);assert.match(html,/รอยืนยัน/);assert.doesNotMatch(html,/0 แผ่น|Synthetic Customer/);assert.deepEqual(m.rows,before.rows);
  assert.equal(api.build(null).available,false);assert.match(api.renderSpec(null,null),/รอยืนยัน/);
});

test('verified empty shortage is not missing evidence and does not create zero customer rows',()=>{
  const m=fixture([stockRow('none',1220,2440,2.5,'AAA','sheet',0)]),out=api.build(m);assert.equal(out.available,true);assert.deepEqual(out.totals,{sheet:0,strip:0});assert.equal(out.specs.length,0);assert.equal(out.orderCount,0);
});

test('building and rendering are immutable pure presentation without network, persistence or cost/allocation methods',()=>{
  const m=fixture(),before=copy(m),out=api.build(m),outBefore=copy(out);api.renderSpec(out,display(m.rows[0]));assert.deepEqual(m,before);assert.deepEqual(out,outBefore);
  const source=readFileSync(new URL('../stock_production_customers.js',import.meta.url),'utf8');assert.doesNotMatch(source,/\bfetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|postMessage|\.save\s*\(|allocateReservations\s*\(|\.innerHTML\s*=|\.value\s*=/);
});
