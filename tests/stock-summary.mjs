import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../stock_summary.js',import.meta.url),'utf8');
const context={window:{},document:{getElementById:()=>null,createElement:()=>({}),head:{append(){}}}};
vm.runInNewContext(fs.readFileSync(new URL('../stock_aging_projection.js',import.meta.url),'utf8'),context);
vm.runInNewContext(source,context);
const {buildModel,renderHTML}=context.window.AAFStockSummary;
const calculate=(r)=>{const p=r.priceObj;const value=p.price*(p.currency==='USD'?34:1);return{price:p.price,curr:p.currency,eq:r.qty*Number(r.w)*Number(r.l)/2976800*Number(r.t)/2.5,value:r.qty*value,freeValue:r.freeQty*value};};
const row={unit:'sheet',key:'1220|2440|2.5|AAA',sku:'AAA12202440025',desc:'Test <img src=x onerror=alert(1)>',size:'Normal',w:'1220',l:'2440',t:'2.5',grade:'AAA',qty:80,baseQty:100,committedQty:20,freeQty:75,d90:90,d180:10,d270:0,d360:0,dOver:0,priceObj:{price:2.352,currency:'USD'},followup:'line 1\nline 2 <script>alert(1)</script>',note:'='.repeat(4000),followupAt:'2026-09-08T08:00:00Z',followupBy:'test <b>',physicalOverride:{at:'2026-09-08T07:00:00Z'},freeOverride:{at:'2026-09-08T08:00:00Z'}};
const data={report:{reportDate:'2026-09-08',sourceRowCount:2},rows:[row,{...row,key:'915|1830|1.60|B',sku:'B09151830016',w:'0915',l:'1830',t:'1.60',grade:'B',qty:0,baseQty:0,freeQty:0,committedQty:0,d90:0,d180:0,priceObj:{price:55,currency:'THB'}}],exchangeRate:34,revision:123,updatedAt:'2026-09-08T08:00:00Z',actor:{token:'not-for-report'},permissions:{adjust:true}};
const before=JSON.stringify(data),m=buildModel(data,calculate),html=renderHTML(m);
assert.equal(JSON.stringify(data),before,'no source mutations');
assert(html.includes('<span>02</span><h3>ภาพรวมรายการขาย · เลือกเดือน</h3>')&&html.includes('id="stock-order-review-slot"'),'section02 allows explicit selected-month review independently from current-month upper cards');
assert(html.includes('class="ss-legacy-sales-services" hidden')&&html.includes('class="ss-legacy-detail" hidden')&&html.includes('<span>03</span><h3>รายละเอียดครบทุกสเปก</h3>'),'legacy services and full source detail remain mounted but hidden, not deleted');
assert(html.indexOf('stock-sales-preview-slot')<html.indexOf('<span>03</span>'),'sales preview is above full spec details');
assert.equal(m.rows[0].t,'1.60','numeric thickness sorting');
assert.equal(m.total.qty,80);assert.equal(m.total.freeQty,75,'manual Free must not be recalculated as 60');
assert.equal(m.total.baseQty,100);assert.equal(m.aging.reduce((a,b)=>a+b,0),100,'Aging stays on email baseline');
assert(Math.abs(m.total.value-80*2.352*34)<1e-8);assert(Math.abs(m.total.freeValue-75*2.352*34)<1e-8);
assert.equal(m.total.eq,80);assert.equal(m.grades.length,9);
assert.equal(m.total.eq4x8,80,'4x8 uses saved Physical, not baseline or manually saved Free');
assert.equal((html.match(/เทียบ 4×8<br><small>หนาเดิม/g)||[]).length,2,'both grouped tables show area equivalent');
assert.equal((html.match(/เทียบ 4×8<br><small>หนา 2.5 mm/g)||[]).length,2,'both grouped tables show volume equivalent');
assert.equal((html.match(/<tfoot>/g)||[]).length,2,'both summaries include conversion totals');
assert.equal(m.total.freeEq4x8,75,'Free equivalents use manually saved Free');
assert.equal(m.total.freeEq,75,'Free volume equivalent uses manually saved Free');
assert.equal(m.total.reservedEq4x8,20);assert.equal(m.total.reservedEq,20);
const near=(actual,expected,message)=>assert(Math.abs(actual-expected)<1e-8,message);
const shown=(value,digits=2)=>Number(value).toLocaleString('th-TH',{maximumFractionDigits:digits});
const kpiCards=(markup)=>{
  const found=[...markup.matchAll(/<div class="ss-kpi ss-kpi-(physical|sold|reserved|free)"[^>]*>/g)];
  const cards=Object.fromEntries(found.map((match,index)=>[match[1],markup.slice(match.index,found[index+1]?.index??markup.indexOf('<p class="ss-help"',match.index))]));
  return {order:found.map(match=>match[1]),cards};
};
const layoutRate=31.9876;
const soldSummary={status:'verified',month:'2026-09',capturedAt:'2026-09-09T08:00:00+07:00',totals:{sheet:{qty:17,eq4x8:12.25,eq:9.5,valueTHB:1000,valueUSD:3.25,unpricedQty:2},strip:{qty:9,eq4x8:1.5,eq:.75,valueTHB:200,valueUSD:1.75,unpricedQty:1}}};
const layoutSource={...data,exchangeRate:layoutRate,soldSummary,rows:[{...row,qty:123,w:'610',l:'1220',t:'3.2'}]};
const layoutSourceBefore=JSON.stringify(layoutSource);
const layoutCalculate=(r)=>{const p=r.priceObj,thb=p.price*(p.currency==='USD'?layoutRate:1);return{price:p.price,curr:p.currency,eq:r.qty*Number(r.w)*Number(r.l)/2976800*Number(r.t)/2.5,value:r.qty*thb,freeValue:r.freeQty*thb};};
const layoutModel=buildModel(layoutSource,layoutCalculate);
const bucket=(sheet,strip,area,volume,value)=>({byUnit:{sheet,strip},eq4x8:area,eq2_5:volume,valueTHB:value,knownValueTHB:value,coverage:{complete:true,pricedSpecCount:1,totalSpecCount:1}});
const previewSummary={version:1,catalog:{hasSavedCatalog:true,fxThbPerUsd:45.4321},physical:bucket(123,11,30.75,39.36,123*2.352*layoutRate),sold:{...bucket(17,9,13.75,10.25,1200+5*layoutRate),loaded:bucket(5,4,4,3,100),paidUnloaded:bucket(12,5,9.75,7.25,1200+5*layoutRate-100)},reserved:bucket(20,0,5,6.4,20*2.352*layoutRate),free:bucket(75,0,18.75,24,75*2.352*layoutRate)};
layoutModel.salesSummary=previewSummary;
const layoutModelBefore=JSON.stringify(layoutModel),layoutHTML=renderHTML(layoutModel);
near(layoutModel.total.freeEq4x8,18.75);near(layoutModel.total.freeEq,24);near(layoutModel.total.reservedEq4x8,5);near(layoutModel.total.reservedEq,6.4);
const unitTHB=2.352*layoutRate;near(layoutModel.total.reservedValue,20*unitTHB,'Reserved money uses FX and saved price');
assert.equal(layoutModel.total.reservedUnpricedQty,0);assert.equal(layoutModel.total.freeQty,75,'manual Free remains authoritative');
assert.equal(layoutModel.sold.qty,17);assert.equal(layoutModel.sold.stripQty,9);near(layoutModel.sold.eq4x8,13.75);near(layoutModel.sold.eq,10.25);
near(layoutModel.sold.value,1200+5*layoutRate,'Sold THB and USD evidence use the displayed FX');assert.equal(layoutModel.sold.unpricedQty,3);
const {order:cardOrder,cards}=kpiCards(layoutHTML);
assert.deepEqual(cardOrder,['physical','sold','reserved','free'],'KPI order is Physical, Sold, Reserved, Free');
assert.equal(Object.keys(cards).length,4,'exactly four KPI cards render');
for(const id of cardOrder){assert.equal((cards[id].match(/<dt>/g)||[]).length,2,id+' has exactly two equivalent subsets');assert.equal((cards[id].match(/class="ss-kpi-value"/g)||[]).length,1,id+' has exactly one money footer');}
assert(cards.physical.includes('<strong>123</strong>'));assert(cards.physical.includes('<dd>30.75 <small>แผ่น</small>'));assert(cards.physical.includes('<dd>39.36 <small>แผ่น</small>'));assert(cards.physical.includes('<b>฿ '+shown(123*unitTHB)+'</b>'));
assert(cards.sold.includes('<strong>17</strong>'));assert(cards.sold.includes('<dd>13.75 <small>แผ่น</small></dd>'));assert(cards.sold.includes('<dd>10.25 <small>แผ่น</small></dd>'));assert(cards.sold.includes('<b>฿ '+shown(1200+5*layoutRate)+'</b>'));assert(cards.sold.includes('ไม้แถบ <b>9</b> ชิ้น'));
assert(cards.reserved.includes('<strong>20</strong>'));assert(cards.reserved.includes('<dd>5 <small>แผ่น</small></dd>'));assert(cards.reserved.includes('<dd>6.4 <small>แผ่น</small></dd>'));assert(cards.reserved.includes('<b>฿ '+shown(20*unitTHB)+'</b>'));
assert(cards.free.includes('<strong>75</strong>'));assert(cards.free.includes('<dd>18.75 <small>แผ่น</small></dd>'));assert(cards.free.includes('<dd>24 <small>แผ่น</small></dd>'));assert(cards.free.includes('<b>฿ '+shown(75*unitTHB)+'</b>'));
assert(cards.physical.includes('<span>มูลค่าสต๊อกรวม</span>'));assert(cards.sold.includes('<span>มูลค่าขายโดยประมาณ</span>'));assert(cards.reserved.includes('<span>มูลค่าจอง · ราคาสต๊อกประมาณการ</span>'));assert(cards.free.includes('<span>มูลค่า Free</span>'));
assert(cards.physical.includes('แผ่น · สต๊อกหลังโยก'));assert(cards.reserved.includes('รายการยังไม่โหลด'));assert(cards.free.includes('คงเหลือหลังหักจองรายสเปก'));
assert(cards.sold.includes('โหลดแล้ว</span><b>5 แผ่น · ไม้แถบ 4 ชิ้น'));assert(cards.sold.includes('ยังไม่โหลด</span><b>12 แผ่น · ไม้แถบ 5 ชิ้น'));
assert(!cards.physical.includes('<strong>134</strong>'),'sheet and strip counts never merge');
const heroMeta=layoutHTML.match(/<div class="ss-hero-meta">[\s\S]*?<\/div><\/div><\/header>/)?.[0];
assert(heroMeta?.includes('class="ss-stamp"')&&heroMeta.includes('class="ss-exchange"'),'FX and spec stamp share the upper-right hero group');
assert(heroMeta.includes('<b>45.4321</b>'),'KPI FX uses committed section02 catalog, not legacy central FX');
assert(!layoutHTML.includes('class="ss-values"'),'standalone value row is removed');
assert.equal(JSON.stringify(layoutSource),layoutSourceBefore,'layout model does not mutate source data');
assert.equal(JSON.stringify(layoutModel),layoutModelBefore,'rendering the KPI layout does not mutate computed totals');
const absentSold=kpiCards(html).cards.sold;
assert.equal(m.sold,null);assert(absentSold.includes('<strong>—</strong>'));assert(!/<dd>\s*[\d,]+(?:\.\d+)? <small>แผ่น<\/small><\/dd>/.test(absentSold),'unknown sold evidence must never emit a numeric sheet equivalent');assert(absentSold.includes('<b>—</b>'));assert(!absentSold.includes('฿ 0'),'missing Sold evidence is unknown, not zero');
const invalidSold=[{...soldSummary,status:'pending'},{...soldSummary,month:'2026-08'},{...soldSummary,capturedAt:'not-a-date'},{...soldSummary,totals:{...soldSummary.totals,strip:null}},{...soldSummary,totals:{...soldSummary.totals,sheet:{...soldSummary.totals.sheet,qty:-1}}}];
for(const evidence of invalidSold){const sampleSource={...data,soldSummary:evidence},snapshot=JSON.stringify(sampleSource),sample=buildModel(sampleSource,calculate);assert.equal(sample.sold,null,'unverified/mismatched/invalid Sold evidence stays unknown');assert.equal(JSON.stringify(sampleSource),snapshot,'Sold validation does not mutate evidence');assert(kpiCards(renderHTML(sample)).cards.sold.includes('<b>—</b>'));}
const unpricedRow={...row,key:'unpriced',priceMissing:true,priceObj:{price:0,currency:'THB'},qty:10,committedQty:7,freeQty:5};
const allUnpriced=buildModel({...data,rows:[unpricedRow]},calculate),allUnpricedHTML=renderHTML(allUnpriced),allUnpricedReserved=kpiCards(allUnpricedHTML).cards.reserved;
assert.equal(allUnpriced.total.reservedUnpricedQty,7);assert(allUnpricedReserved.includes('<b>—</b>'),'all-unpriced Reserved money is unknown, not zero');assert(!allUnpricedReserved.includes('฿ 0'));
assert(allUnpricedHTML.includes('กำลังตรวจชุดราคาที่บันทึก'),'prices stay unknown until the independent saved catalog is verified');
const partialReserved=buildModel({...data,rows:[row,unpricedRow]},calculate);
partialReserved.salesSummary={...previewSummary,reserved:{...previewSummary.reserved,valueTHB:null,knownValueTHB:777,coverage:{complete:false,pricedSpecCount:1,valuedSpecCount:1,totalSpecCount:2}}};
const partialReservedCard=kpiCards(renderHTML(partialReserved)).cards.reserved;
near(partialReserved.total.reservedValue,20*2.352*34);assert.equal(partialReserved.total.reservedUnpricedQty,7);assert(partialReservedCard.includes('<b>฿ 777</b>'));assert(partialReservedCard.includes('บางส่วน'));assert(partialReservedCard.includes('ไม่ตีรายการที่ไม่มีราคาเป็นศูนย์'));
const noPriceSummary={...previewSummary,reserved:{...previewSummary.reserved,valueTHB:null,knownValueTHB:0,coverage:{complete:false,pricedSpecCount:0,totalSpecCount:2}}};
assert(kpiCards(renderHTML({...partialReserved,salesSummary:noPriceSummary})).cards.reserved.includes('<b>—</b>'));
const noFxSummary={...previewSummary,free:{...previewSummary.free,valueTHB:null,knownValueTHB:0,coverage:{complete:false,pricedSpecCount:2,valuedSpecCount:0,totalSpecCount:2}}};
assert(kpiCards(renderHTML({...partialReserved,salesSummary:noFxSummary})).cards.free.includes('<b>—</b>'),'USD prices without committed FX are unknown, not zero');
const rawFive={...row,key:'raw-5-F',sku:'RAW5F',grade:'F',t:'5',qty:0,baseQty:141,committedQty:0,freeQty:0,d90:1,d180:2,d270:30,d360:40,dOver:68,rawSource:true};
const rawQuarter={...row,key:'raw-1.6-AAA',sku:'RAW16AAA',grade:'AAA',w:'610',l:'1220',t:'1.6',qty:0,baseQty:100,committedQty:0,freeQty:0,d90:10,d180:20,d270:30,d360:20,dOver:20,rawSource:true};
const movedPhysical={...row,key:'derived-5.5-F',sku:'',grade:'F',t:'5.5',qty:141,baseQty:999,committedQty:0,freeQty:141,d90:999,d180:999,d270:999,d360:999,dOver:999,rawSource:false};
const agingSource={...data,rows:[rawFive,rawQuarter,movedPhysical]},agingSourceBefore=JSON.stringify(agingSource),agingModel=buildModel(agingSource,calculate),agingHTML=renderHTML(agingModel);
assert.equal(JSON.stringify(agingSource),agingSourceBefore,'Aging aggregation never mutates source rows');
assert.deepEqual(Array.from(agingModel.aging),[11,22,60,60,88],'five raw mail buckets stay exact');
assert.equal(agingModel.total.agingBaseQty,241,'Aging base excludes derived/transfer rows');
assert.equal(agingModel.total.aging90,11);assert.equal(agingModel.total.aging180,22);assert.equal(agingModel.total.agingOver180,208,'>180 is d270 + d360 + dOver without boundary overlap');
assert.equal(agingModel.total.aging90+agingModel.total.aging180+agingModel.total.agingOver180,agingModel.total.agingBaseQty,'three Aging columns reconcile to raw mail base');
const gradeF=agingModel.grades.find(([grade])=>grade==='F')[1],thick5=agingModel.thickness.find(([thick])=>thick==='5')[1],thick55=agingModel.thickness.find(([thick])=>thick==='5.5')[1];
assert.equal(gradeF.qty,141);assert.equal(gradeF.aging90,1);assert.equal(gradeF.aging180,2);assert.equal(gradeF.agingOver180,138,'Aging stays on source 5 mm F while Physical moved to 5.5 mm F');
assert.equal(thick5.qty,0);assert.equal(thick5.agingOver180,138,'Physical zero does not remove raw Aging');
assert.equal(thick55.qty,141);assert.equal(thick55.aging90+thick55.aging180+thick55.agingOver180,0,'derived thickness receives no guessed Aging');
assert.deepEqual(Array.from(agingModel.agingEquivalent),[3.5,7,37.5,45,73],'original mail area-equivalent evidence is retained separately');
assert.deepEqual(Array.from(agingModel.agingEquivalentByThickness,([thick])=>thick),['1.6','5'],'original mail thickness groups remain unchanged');
assert.equal(agingModel.postTransferAging.status,'pending','old fixture lacks verified transfer provenance');
assert.match(agingHTML,/data-aging-projection="pending"/,'missing projection evidence remains visibly pending');
assert.equal((agingHTML.match(/<svg class="ss-aging-svg"/g)||[]).length,0,'never silently fall back to a raw-basis chart');
assert(!agingHTML.includes('รวม Aging 166 แผ่นเทียบ 1,220 × 2,440 มม.'),'raw total is not mislabeled as post-transfer Physical');
assert(!/(?:new\s+Chart|chart\.js)/i.test(source),'Aging chart adds no external chart dependency');
assert(!agingHTML.includes('Physical และ Free รวมการปรับที่กดเซฟแล้ว'),'removed Physical/Free help paragraph stays absent');
assert(!agingHTML.includes('ยอดเทียบขนาดใช้ Physical ที่เซฟแล้ว'),'removed conversion help paragraph stays absent');
assert(/\.ss-aging\{padding:12px;/.test(source)&&/\.ss-aging h3\{[^}]*font-size:13px/.test(source),'yellow Aging panel keeps compact padding and heading');
assert(/\.ss-aging-grid small\{font-size:10px/.test(source)&&/\.ss-aging-grid b\{[^}]*font-size:16px/.test(source),'yellow Aging labels and numbers keep compact sizing');
assert(/\.ss-aging-svg\{[^}]*height:190px/.test(source),'Aging chart keeps the compact 190px height');
assert(/\.ss-aging-insights h4\{font-size:10px/.test(source)&&/\.ss-aging-insights span\{[^}]*font-size:9px/.test(source)&&/\.ss-aging-insights b\{[^}]*font-size:10px/.test(source),'Aging insight text keeps compact 10/9px sizing');
const summaryGroups=[...agingHTML.matchAll(/<section class="ss-group"[^>]*>[\s\S]*?<\/section>/g)].map(match=>match[0]);
assert.equal(summaryGroups.length,2,'grade and thickness summaries both render');
assert(summaryGroups[1].includes('data-thickness-parent="5"')&&summaryGroups[1].includes('data-thickness-parent="1.6"'),'full warehouse table retains zero-Physical thicknesses and their raw Aging');
assert(summaryGroups[1].includes('data-thickness-parent="5.5"'),'nonzero fractional thickness remains unchanged');
assert(agingHTML.includes('ความหนา 5 mm')&&agingHTML.includes('ดู Aging ต้นฉบับจากเมล'),'zero display filtering preserves detail and original Aging evidence');
assert(summaryGroups[0].includes('<th scope="row">AAA</th>'),'grade labels are not formatted as thickness');
for(const thick of [2,3]){
  const wholeSource={...data,rows:[{...row,t:String(thick)}]},wholeBefore=JSON.stringify(wholeSource),wholeModel=buildModel(wholeSource,calculate);
  const wholeHTML=renderHTML(wholeModel),wholeTable=[...wholeHTML.matchAll(/<section class="ss-group"[^>]*>[\s\S]*?<\/section>/g)][1][0];
  assert(wholeTable.includes('data-thickness-toggle="'+thick+'"')&&wholeTable.includes('<span>'+thick+'.0</span></button>'),'whole thickness follows owner examples 2.0 and 3.0');
  assert.equal(wholeModel.thickness[0][0],String(thick),'display formatting preserves matching keys');
  assert.equal(JSON.stringify(wholeSource),wholeBefore,'display formatting preserves data and calculations');
}
for(const group of summaryGroups){
  assert.equal((group.match(/rowspan="2"/g)||[]).length,9,'12-column table has nine fixed headers');assert.equal((group.match(/colspan="3"/g)||[]).length,1,'three Aging columns share one mail header');
  assert(group.includes('0–90')&&group.includes('91–180')&&group.includes('&gt;180 วัน'));assert(!group.includes('หน่วยตามเมล (แผ่น/ชิ้น)'));assert.match(group,/<small\b(?=[^>]*\bhidden\b)(?=[^>]*\bdata-internal-metadata\b)[^>]*>Aging เมล = ยอดต้นฉบับก่อนโยก<\/small>/,'Aging explanation is retained as hidden metadata, not a visible heading caption');
  const footer=group.match(/<tfoot><tr>([\s\S]*?)<\/tr>/)?.[1];assert.equal((footer?.match(/<(?:th|td)\b/g)||[]).length,12,'first footer has exactly twelve cells');
  assert(footer.includes('>11</td>')&&footer.includes('>22</td>')&&footer.includes('>208</td>'),'footer repeats exact raw Aging totals');
}
assert.equal((agingHTML.match(/aria-label="[^"]*12 คอลัมน์ เลื่อนแนวนอนได้"/g)||[]).length,2,'both wide tables expose their scroll region');
assert(/\.ss-group\{[^}]*min-width:0/.test(source)&&/\.ss-group-scroll\{[^}]*max-width:100%[^}]*overflow-x:auto/.test(source),'wide tables scroll internally without widening the page');
assert(/\.ss-groups\{[^}]*grid-template-columns:1fr;/.test(source),'expanded12-column summaries each get full width');
assert(/\.ss-group table\{[^}]*table-layout:fixed[^}]*font-size:11px[^}]*min-width:1080px/.test(source),'expanded table retains readable numeric widths and scrolls within its card');
assert(/\.ss-group th,[^}]*\.ss-group td\{padding:7px 3px\}/.test(source)&&/\.ss-group thead th\{font-size:10px\}/.test(source),'compact cells and headers remain explicitly readable');
for(const rule of ['nth-child(1){width:5%}','nth-child(2){width:4%}','nth-child(n+3):nth-child(-n+7){width:9%}','nth-child(8){width:24%}','nth-child(9),[data-aaf-stock-summary] .ss-group thead tr:first-child th:nth-child(10){width:11%}'])assert(source.includes(rule),'missing compact column allocation: '+rule);
assert(!source.includes('min-width:980px'),'desktop tables no longer require horizontal scrolling');
assert(/@media\(max-width:1450px\)\{[^}]*\.ss-groups\{grid-template-columns:1fr/.test(source),'narrow screens stack the two summary cards');
assert(/\.ss-group thead small\{font-size:9px/.test(source),'wrapped narrow header text keeps the approved minimum size');
const conversionCases=[
  [100,'1220','2440','2.5',100,100],
  [100,'1220','2440','3.2',100,128],
  [100,'610','1220','1.6',25,16],
  [100,'0915','1830','1.60',56.25,36],
  [122,'1270','2440','3.2',127,162.56],
  [0,'610','1220','1.6',0,0]
];
for(const [qty,w,l,t,area,volume] of conversionCases){
  const sample=buildModel({...data,rows:[{...row,qty,w,l,t}]},calculate);
  assert(Math.abs(sample.total.eq4x8-area)<1e-8);
  assert(Math.abs(sample.total.eq-volume)<1e-8);
  assert(Math.abs(sample.grades.find(([g])=>g==='AAA')[1].eq4x8-area)<1e-8);
  assert(Math.abs(sample.thickness[0][1].eq-volume)<1e-8);
}
const mixed=buildModel({...data,rows:[{...row,qty:100,w:'610',l:'1220',t:'1.60'},{...row,key:'other',qty:100,t:'3.2'}]},calculate);
assert.equal(mixed.total.qty,200);assert.equal(mixed.total.eq4x8,125);assert.equal(mixed.total.eq,144);
assert.equal(mixed.grades.find(([g])=>g==='AAA')[1].eq4x8,125);
assert.equal(mixed.grades.find(([g])=>g==='AAA')[1].eq,144);
const fractional=buildModel({...data,rows:[{...row,qty:1,w:'10',l:'10'},{...row,key:'small2',qty:1,w:'10',l:'10'}]},calculate);
assert.equal(fractional.total.eq4x8,200/2976800,'sum full precision before formatting');
assert.throws(()=>buildModel({...data,rows:[{...row,w:'1e308',l:'1e308'}]},calculate));
assert(renderHTML(buildModel({...data,rows:[{...row,w:'1219.2',l:'2438.4'}]},calculate)).includes('1,219.2 × 2,438.4'));
const snapshotText=renderHTML(m);data.rows[0].note='unsaved later change';assert.equal(renderHTML(m),snapshotText,'captured report stays immutable');data.rows[0].note=row.note='='.repeat(4000);
assert(!JSON.stringify(m).includes('not-for-report'));assert(!html.includes('<script>'));
assert(html.includes('&lt;script&gt;'));assert(html.includes('='.repeat(4000)));assert(html.includes('2.352'));
assert.equal((html.match(/class="ss-stock-row"/g)||[]).length,2);
assert(!/data-(?:draft|save|reset|price|currency)=/.test(html));
assert(!/(?:localStorage|sessionStorage)\s*\./.test(source));
assert.throws(()=>buildModel({...data,rows:[{...row,qty:NaN}]},calculate));
assert.throws(()=>buildModel({...data,rows:[{...row,freeQty:-1}]},calculate));
assert.throws(()=>buildModel({...data,rows:[{...row,w:'invalid'}]},calculate));
assert.throws(()=>buildModel({...data,report:null},calculate));
const bulk=buildModel({...data,rows:Array.from({length:107},(_,i)=>({...row,key:String(i),note:i===106?'LAST ROW NOTE':''}))},calculate);
const bulkHTML=renderHTML(bulk);
assert.equal((bulkHTML.match(/class="ss-stock-row"/g)||[]).length,107);assert(bulkHTML.includes('LAST ROW NOTE'));assert(bulkHTML.includes('107 / 107'));

// Synthetic integration: Aging renders the same post-transfer basis as the
// Physical card, while original mail fields and source tables stay unchanged.
const agingUIRow=fields=>{
  const r={...row,unit:'sheet',rawSource:true,movedTo:null,physicalOverride:null,freeOverride:null,...fields};
  return {...r,key:`w${Number(r.w)}_l${Number(r.l)}_t${Number(r.t)}_g${r.grade}`};
};
const targetAge=agingUIRow({w:'1260',baseQty:8,qty:20,sellableBaseQty:20,freeQty:13,committedQty:7,d90:2,d180:3,d270:2,d360:1,dOver:0});
const sourceAge=agingUIRow({w:'1270',baseQty:12,qty:0,sellableBaseQty:0,freeQty:0,committedQty:0,d90:4,d180:3,d270:2,d360:2,dOver:1,movedTo:targetAge.key});
const stripAge=agingUIRow({w:'25',l:'2000',t:'3.2',grade:'B',unit:'strip',baseQty:200,qty:200,sellableBaseQty:200,freeQty:160,committedQty:40,d90:150,d180:50,d270:0,d360:0,dOver:0});
const integratedSource={...data,rows:[sourceAge,targetAge,stripAge]},integratedBefore=JSON.stringify(integratedSource);
const integratedModel=buildModel(integratedSource,calculate),integratedHTML=renderHTML(integratedModel),projection=integratedModel.postTransferAging;
assert.equal(projection.status,'verified');assert.equal(JSON.stringify(integratedSource),integratedBefore);
near(projection.projected.sheet.eq4x8,integratedModel.total.eq4x8);
near(projection.projected.strip.eq4x8,integratedModel.total.stripEq4x8);
near(projection.projected.eq4x8,integratedModel.total.eq4x8+integratedModel.total.stripEq4x8);
assert.match(integratedHTML,/data-aging-projection="verified"/);
for(const [kind,value]of [['sheet',projection.projected.sheet.eq4x8],['strip',projection.projected.strip.eq4x8],['combined',projection.projected.eq4x8]]){
  const card=integratedHTML.match(new RegExp('<div class="ss-aging-basis ss-aging-basis-'+kind+'">([\\s\\S]*?)<\\/div>'))?.[1];
  assert(card?.includes('<b>'+shown(value)+'</b>'),kind+' Aging equivalent shown explicitly');
}
assert(integratedHTML.includes('รวม Aging หลังโยก '+shown(projection.projected.eq4x8)+' แผ่นเทียบ 4×8 · ตรงกับกล่องสต๊อกจริง'));
assert.equal((integratedHTML.match(/class="ss-aging-strip-bar"/g)||[]).length,2,'strip bars remain visually separate from sheets');
assert(integratedHTML.includes('class="ss-aging-grid ss-aging-projected-buckets"'));
assert.match(integratedHTML,/<details class="ss-aging-raw"><summary>/,'original mail detail remains present and collapsed by default');
assert(!integratedHTML.includes('<details class="ss-aging-raw" open'));
assert.equal(integratedModel.rows.find(r=>r.key===sourceAge.key).d90,4,'raw source retains its original age');
assert.equal(integratedModel.rows.find(r=>r.key===targetAge.key).d90,2,'raw destination retains its own age, not the projected sum');
assert.equal(projection.rows.find(r=>r.key===targetAge.key).aging[0],6,'chart uses the separately projected destination age');
assert.equal(integratedModel.total.byUnit.sheet.agingBaseQty,20);assert.equal(integratedModel.total.byUnit.strip.agingBaseQty,200);
const adjustedSource={...integratedSource,rows:[sourceAge,{...targetAge,qty:22,physicalOverride:{value:22,reportDate:integratedSource.report.reportDate}},stripAge]};
const adjustedModel=buildModel(adjustedSource,calculate),adjustedHTML=renderHTML(adjustedModel);
assert.equal(adjustedModel.postTransferAging.status,'adjusted');
assert(adjustedHTML.includes('class="ss-aging-adjustment"')&&adjustedHTML.includes('ยังไม่ทราบอายุ'),'manual adjustments have a separate unknown-age disclosure');
assert(!adjustedHTML.includes('แผ่นเทียบ 4×8 · ตรงกับกล่องสต๊อกจริง</div>'),'unaged adjustment is not silently pushed into age bands');
for(const entry of ['stock_manager.html','stock_report.html']){
  const page=fs.readFileSync(new URL('../'+entry,import.meta.url),'utf8');
  const agingIndex=page.indexOf('src="stock_aging_projection.js'),summaryIndex=page.indexOf('src="stock_summary.js');
  assert(agingIndex>=0&&agingIndex<summaryIndex,entry+' loads projection before summary');
}
console.log('Stock summary checks passed: totals, manual Free, saved-state isolation, XSS, all 107 rows.');
