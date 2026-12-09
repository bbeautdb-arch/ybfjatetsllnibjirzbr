import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url),api=require('../stock_live_sales_cards.js'),header=require('../stock_order_header.js');
const now=Date.now(),month=api.currentMonth(now),capturedAt=new Date(now-1000).toISOString(),day=month+'-01';
const copy=v=>JSON.parse(JSON.stringify(v));
const warehouse={stockReportDate:day,stockRevision:7,physical:{quantity:{sheet:100,strip:20},eq4x8:101,eq25:101,complete:false},free:{quantity:{sheet:50,strip:10},eq4x8:50.5,eq25:50.5,complete:false}};
const row=(id,category,quantity,extra={})=>({id,orderId:id,originalId:id,primaryCustomer:'Synthetic '+id,document:'TEST-'+id,invoice:'',widthMm:1220,lengthMm:2440,thicknessMm:2.5,grade:'AAA',unit:'sheet',quantity,equivalent25:quantity,category,goodsStatus:category==='loaded'?'โหลดแล้ว':'รอผลิต',...extra});
const distinct=(rows,key)=>new Set(rows.map(r=>typeof r[key]==='string'?r[key].trim():'').filter(Boolean)).size;
const summary=rows=>({orders:distinct(rows,'orderId'),customers:distinct(rows,'primaryCustomer'),originalItems:distinct(rows,'originalId'),displayRows:rows.length,sheets:rows.filter(r=>r.unit==='sheet').reduce((s,r)=>s+(r.quantity??0),0),strips:rows.filter(r=>r.unit==='strip').reduce((s,r)=>s+(r.quantity??0),0),sheetEquivalent25:rows.filter(r=>r.unit==='sheet').reduce((s,r)=>s+(r.equivalent25??0),0),stripEquivalent25:rows.filter(r=>r.unit==='strip').reduce((s,r)=>s+(r.equivalent25??0),0),equivalent25:rows.reduce((s,r)=>s+(r.equivalent25??0),0),quantityMissing:rows.filter(r=>r.quantity===null).length,unitMissing:rows.filter(r=>!['sheet','strip'].includes(r.unit)).length,equivalentMissing:rows.filter(r=>r.equivalent25===null).length,money:{USD:100,THB:20,missing:0}});
const group=(id,rows)=>({id,rows,summary:summary(rows),finance:{received:{USD:40,THB:20,missing:0},outstanding:{USD:60,THB:0,missing:0,schedule:{thisMonth:{USD:60,THB:0},otherMonths:{USD:0,THB:0},unknownMonth:{USD:0,THB:0}}},lc:{received:{USD:0,THB:0}},pendingDocuments:[]}});
function fixture(){const rows=[row('a','loaded',10),row('b','waiting',20),row('c','confirmed',30)],confirmed=group('confirmed-all',rows);confirmed.loaded=group('loaded',rows.filter(r=>r.category==='loaded'));confirmed.pending=group('pending',rows.filter(r=>r.category!=='loaded'));confirmed.vessel=group('waiting',rows.filter(r=>r.category==='waiting'));confirmed.pi=group('confirmed',rows.filter(r=>r.category==='confirmed'));return{schemaVersion:'aaf-sales-current-stock-cards-v1',available:true,complete:true,month,proof:{source:{month,mode:'live',connectorVerified:true,capturedAt,checksum:null},stock:{reportDate:day,revision:7,checksum:null},projectionChecksum:'derived-fnv1a32-01234567',checksumBasis:'derived-whitelisted-current-month-projection-not-native-source-checksum'},groups:{confirmed,negotiation:group('negotiation',[row('n','negotiation',5)])}};}
function withConfirmed(rows){const v=fixture(),confirmed=group('confirmed-all',rows);confirmed.loaded=group('loaded',rows.filter(r=>r.category==='loaded'));confirmed.pending=group('pending',rows.filter(r=>r.category!=='loaded'));confirmed.vessel=group('waiting',rows.filter(r=>r.category==='waiting'));confirmed.pi=group('confirmed',rows.filter(r=>r.category==='confirmed'));v.groups.confirmed=confirmed;return copy(v);}
test('fresh canonical groups retain confirmed=loaded+vessel+PI and separated exact-size equivalents',()=>{const v=fixture(),before=copy(v),out=api.validate(v,warehouse,now);assert.equal(out.available,true);assert.equal(out.groups.confirmed.summary.sheets,60);assert.equal(out.groups.confirmed.pending.summary.sheets,50);assert.deepEqual(v,before);});
test('current-month negotiation-only card explicitly excludes forecasts and unresolved statuses',()=>{
 const v=fixture(),show=()=>api.renderCard('reserved',v,new Set(),warehouse,now);
 assert.match(show(),/เจรจาจริง · ไม่รวม Forecast/);assert.match(show(),/เฉพาะใบเจรจาที่ระบุสถานะได้/);
 for(const extra of [{sourceForecast:true},{sourceCategory:'forecast'},{sourceRef:{collection:'forecastLines'}},{unclassifiedStatus:true}]){
  v.groups.negotiation=group('negotiation',[row('n','negotiation',5,extra)]);
  assert.equal(api.validate(v,warehouse,now).available,false);assert.doesNotMatch(show(),/ss-overview-quantity/);
 }
});
test('real warehouseProjection string revision matches the numeric canonical sales proof without changing stock',()=>{
  const model={reportDate:day,revision:'7',rows:[{key:'synthetic-sheet',unit:'sheet',w:1220,l:2440,t:2.5,grade:'AAA',qty:100,freeQty:50,committedQty:50}]},before=copy(model);
  const projected=header.warehouseProjection(model),projectionBefore=copy(projected);
  assert.equal(projected.stockRevision,'7');
  assert.equal(api.validate(fixture(),projected,now).available,true);
  const html=header.render(null,new Set(),projected,'',null,null,null,fixture());
  assert.match(card(html,'sold'),/ss-overview-quantity/);
  assert.doesNotMatch(card(html,'sold'),/ฐานสต๊อกของหน้าประชุมกับหน้าสต๊อกไม่ตรงกัน/);
  assert.deepEqual(model,before);assert.deepEqual(projected,projectionBefore);
  for(const revision of ['',null,undefined,false,'7.0','07','7junk',-1,7.1,'9007199254740992','8']){
    const invalid=header.warehouseProjection({...model,revision});
    assert.equal(api.validate(fixture(),invalid,now).available,false,String(revision));
  }
});
test('native checksum absence is explicit derived proof, never fabricated native SHA',()=>{const v=fixture();assert.equal(api.validate(v,warehouse,now).available,true);delete v.proof.projectionChecksum;assert.equal(api.validate(v,warehouse,now).available,false);});
test('native stock checksum mismatch fails closed when both snapshots expose it, without requiring a fabricated hash',()=>{
  const v=fixture();v.proof.stock.checksum='sha256:synthetic-stock-one';
  assert.equal(api.validate(v,{...warehouse,stockChecksum:'sha256:synthetic-stock-one'},now).available,true);
  assert.equal(api.validate(v,{...warehouse,stockChecksum:'sha256:synthetic-stock-two'},now).available,false);
  for(const stockChecksum of [undefined,null,''])assert.equal(api.validate(v,{...warehouse,stockChecksum},now).available,true);
  const old=fixture();assert.equal(api.validate(old,{...warehouse,stockChecksum:'sha256:synthetic-stock-one'},now).available,true);
  assert.equal(old.proof.stock.checksum,null);assert.match(old.proof.projectionChecksum,/^derived-fnv1a32-/);
});
test('month, auth/source freshness, future timestamp and stock identity mismatches fail closed',()=>{for(const change of [v=>v.month='2020-01',v=>v.proof.source.month='2020-01',v=>v.proof.source.mode='snapshot',v=>v.proof.source.connectorVerified=false,v=>v.proof.source.capturedAt=new Date(now+100000).toISOString(),v=>v.proof.stock.revision=8,v=>v.proof.stock.reportDate='2020-01-01',v=>v.available=false]){const v=fixture();change(v);assert.equal(api.validate(v,warehouse,now).available,false,String(change));}});
test('tampered source quantities, sums or repeated rows are not accepted as current cards',()=>{for(const change of [v=>v.groups.confirmed.summary.sheets++,v=>v.groups.confirmed.rows.push(copy(v.groups.confirmed.rows[0])),v=>v.groups.confirmed.pending.rows.pop(),v=>v.groups.confirmed.rows[0].equivalent25=999,v=>v.groups.confirmed.rows[0].lengthMm=2000]){const v=fixture();change(v);assert.equal(api.validate(v,warehouse,now).available,false,String(change));}});
test('internally consistent subgroup totals still fail when their canonical parent row differs',()=>{
  for(const groupName of ['loaded','pending','vessel','pi']){
    const v=copy(fixture()),target=v.groups.confirmed[groupName];
    target.rows[0].quantity+=180;target.rows[0].equivalent25+=180;target.summary=summary(target.rows);
    const before=copy(v),out=api.validate(v,warehouse,now);
    assert.equal(out.available,false,groupName);assert.match(out.reason,/ไม่ตรงกับชุดขายยืนยันเดียวกัน/);assert.deepEqual(v,before);
    assert.doesNotMatch(api.renderCard('sold',v,new Set(),warehouse,now),/ss-overview-quantity/);
  }
});
test('same row ID cannot conceal different exact specification, customer, status or native provenance',()=>{
  const changes={orderId:'different-order',originalId:'different-item',sourceItemId:'different-source-item',document:'TEST-OTHER',invoice:'INV-OTHER',customer:'Other customer',primaryCustomer:'Other primary',salesperson:'Other salesperson',grade:'B',goodsStatus:'พร้อมโหลด',salesStatus:'different-status',paymentStatus:'different-payment',mixed:true,originalGrade:'MIX',ratio:.85,originalQuantity:999,sourceForecast:true,sourceCategory:'forecast',sourceRef:{collection:'deals',id:'different-native',month,productIndex:0},orderAmount:{value:50,currency:'USD'},payment:{status:'received'},pricing:{basis:'page09-native-line'}};
  for(const [field,value]of Object.entries(changes)){
    const v=copy(fixture()),target=v.groups.confirmed.pending;target.rows[0][field]=value;target.summary=summary(target.rows);
    assert.equal(api.validate(v,warehouse,now).available,false,field);
  }
  const reversed=copy(fixture());[reversed.groups.confirmed.pending.rows[0].widthMm,reversed.groups.confirmed.pending.rows[0].lengthMm]=[2440,1220];
  assert.equal(api.validate(reversed,warehouse,now).available,false,'source dimensions are unchanged even for a warehouse allocation alias');
});
test('subgroup identity checks are order-independent but do not join IDs with an ambiguous delimiter',()=>{
  const v=withConfirmed([row('a','loaded',10),row('b|c','waiting',20)]);v.groups.confirmed.loaded.rows[0].id='a|b';v.groups.confirmed.pending.rows[0].id='c';v.groups.confirmed.vessel.rows[0].id='c';
  assert.equal(api.validate(v,warehouse,now).available,false,'same joined string is not the same ID set');
  const reordered=copy(fixture());reordered.groups.confirmed.rows.reverse();reordered.groups.confirmed.pending.rows.reverse();
  assert.equal(api.validate(reordered,warehouse,now).available,true);
});
test('every group validates distinct customers and display rows instead of trusting labels',()=>{
  for(const name of ['confirmed','negotiation','loaded','pending','vessel','pi'])for(const field of ['customers','displayRows']){
    const v=copy(fixture()),target=['confirmed','negotiation'].includes(name)?v.groups[name]:v.groups.confirmed[name];target.summary[field]++;
    assert.equal(api.validate(v,warehouse,now).available,false,name+' '+field);
  }
});
test('duplicate and blank canonical row identities fail within groups and across confirmed versus negotiation',()=>{
  for(const id of ['a',' a ','   ']){
    const v=withConfirmed([row('a','loaded',10),row(id,'waiting',20)]);assert.equal(api.validate(v,warehouse,now).available,false,JSON.stringify(id));
  }
  const cross=copy(fixture());cross.groups.negotiation.rows[0].id=' a ';
  assert.equal(api.validate(cross,warehouse,now).available,false,'one row cannot appear in both top-level groups');
});
test('partial shipments and MIX rows use union order/customer/item counts, never sums of subgroup counts',()=>{
  const common={orderId:' QT-ONE ',originalId:' PRODUCT-ONE ',primaryCustomer:' Customer One ',mixed:true};
  const v=withConfirmed([row('part-loaded','loaded',10,common),row('part-waiting-aaa','waiting',85,{...common,primaryCustomer:'Customer One',ratio:.85}),row('part-pi-b','confirmed',15,{...common,originalId:'PRODUCT-ONE',grade:'B',ratio:.15})]),before=copy(v);
  assert.equal(v.groups.confirmed.summary.orders,1);assert.equal(v.groups.confirmed.summary.customers,1);assert.equal(v.groups.confirmed.summary.originalItems,1);
  assert.equal(v.groups.confirmed.loaded.summary.orders+v.groups.confirmed.pending.summary.orders,2);
  assert.equal(api.validate(v,warehouse,now).available,true);assert.deepEqual(v,before);
});
test('unknown quantities, dimensions and customer names remain partial without rejecting a matching partition',()=>{
  const v=withConfirmed([row('known','loaded',10),row('unknown-qty','waiting',null,{equivalent25:null,primaryCustomer:null}),row('unknown-spec','confirmed',5,{widthMm:null,equivalent25:null,primaryCustomer:'  ',originalId:null}),row('unknown-unit','confirmed',7,{unit:null,equivalent25:null})]);v.complete=false;
  const before=copy(v),out=api.validate(v,warehouse,now);assert.equal(out.available,true);assert.equal(out.groups.confirmed.summary.sheets,15);assert.equal(out.groups.confirmed.summary.quantityMissing,1);assert.equal(out.groups.confirmed.summary.unitMissing,1);assert.equal(out.groups.confirmed.summary.equivalentMissing,3);assert.equal(out.groups.confirmed.summary.customers,2);assert.deepEqual(v,before);
  assert.match(api.renderCard('sold',v,new Set(),warehouse,now),/ข้อมูลบางส่วน/);
  const changed=copy(v);changed.groups.confirmed.pending.rows[0].widthMm=null;
  assert.equal(api.validate(changed,warehouse,now).available,false,'unknown versus known subgroup evidence is not interchangeable');
});
test('nested native evidence uses structural equality rather than property insertion order',()=>{
  const ref={collection:'deals',id:'native-one',month,productIndex:0},v=withConfirmed([row('a','loaded',10,{sourceRef:ref})]);
  v.groups.confirmed.loaded.rows[0].sourceRef={productIndex:0,month,id:'native-one',collection:'deals'};
  assert.equal(api.validate(v,warehouse,now).available,true);
  v.groups.confirmed.loaded.rows[0].sourceRef.productIndex=1;
  assert.equal(api.validate(v,warehouse,now).available,false);
});
test('Forecast never leaks into the upper negotiation card',()=>{const v=fixture();v.groups.negotiation.rows[0].sourceForecast=true;assert.equal(api.validate(v,warehouse,now).available,false);});
test('partial verified totals stay visible with a partial label, not complete or fabricated zeros',()=>{const v=fixture();v.complete=false;assert.equal(api.validate(v,warehouse,now).available,true);const html=api.renderCard('sold',v,new Set(),warehouse,now);assert.match(html,/ข้อมูลบางส่วน/);assert.match(html,/60/);});
test('money remains USD plus THB; receipt, outstanding and LC are separate',()=>{const html=api.renderCard('sold',fixture(),new Set(),warehouse,now);assert.match(html,/USD 100 \+ THB 20/);assert.match(html,/รับแล้ว/);assert.match(html,/รอรับอีก/);assert.match(html,/ได้ LC แล้ว · ยังไม่ใช่เงินสด/);assert.match(html,/รอรับในเดือนนี้/);});
test('details stay collapsed, are expandable and escape customer/source text',()=>{const v=fixture();v.groups.confirmed.rows[0].document='<script>alert(1)</script>';const html=api.renderCard('sold',v,new Set(),warehouse,now);assert.match(html,/id="ss-card-details-sold" hidden/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>alert/);assert.match(api.renderCard('sold',v,new Set(['sold']),warehouse,now),/data-stock-card-navigate="sold"/);});
function card(html,id){const start=html.indexOf('data-stock-card="'+id+'"'),begin=html.lastIndexOf('<div',start),tokens=/<\/?div\b[^>]*>/g;tokens.lastIndex=begin;let depth=0,m;while((m=tokens.exec(html))){depth+=m[0].startsWith('</')?-1:1;if(depth===0)return html.slice(begin,tokens.lastIndex);}throw Error('card missing');}
test('only sold and negotiation render paths change; Physical and Free HTML remain exactly identical',()=>{const original=header.render(null,new Set(),warehouse),next=header.render(null,new Set(),warehouse,'',null,null,null,fixture());assert.equal(card(next,'physical'),card(original,'physical'));assert.equal(card(next,'free'),card(original,'free'));assert.match(card(next,'sold'),/data-live-sales-card="v1"/);assert.match(card(next,'reserved'),/data-live-sales-card="v1"/);});
test('owner live projection absence does not fall back to old saved source or zero',()=>{const html=header.render(null,new Set(),warehouse,'',null,null,null,{available:false,reason:'synthetic pending'});assert.match(card(html,'sold'),/synthetic pending/);assert.doesNotMatch(card(html,'sold'),/ss-overview-quantity/);});
test('new renderer has no network, storage or business mutation methods',()=>{const js=readFileSync(new URL('../stock_live_sales_cards.js',import.meta.url),'utf8');assert.doesNotMatch(js,/\b(?:fetch|localStorage|sessionStorage|postMessage|setDoc|updateDoc|requestChange)\s*\(/);});
test('manager uses the Sales04-aware summary; standalone export keeps the original cache tags',()=>{for(const file of ['stock_manager.html','stock_report.html']){const html=readFileSync(new URL('../'+file,import.meta.url),'utf8'),manager=file==='stock_manager.html';assert.ok(html.includes('stock_summary.js?v='+(manager?'20261210-p09-totals-v1':'20261210-mail-prices-v1')));assert.match(html,/stock_order_header\.js\?v=20261210-mail-prices-v1/);assert.match(html,/stock_live_sales_cards\.js\?v=20261210-mail-prices-v1/);assert.ok(html.indexOf('stock_live_sales_cards.js')<html.indexOf('stock_order_header.js'));assert.equal(html.includes('stock_sales04_feed.js'),manager);}});
