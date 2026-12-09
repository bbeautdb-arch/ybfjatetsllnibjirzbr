import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const header=createRequire(import.meta.url)('../stock_order_header.js');
const win={AAFOrderHeader:header};
vm.runInNewContext(readFileSync(new URL('../stock_summary.js',import.meta.url),'utf8'),{window:win,document:{getElementById:()=>null,createElement:()=>({}),head:{append(){}}}});
const api=win.AAFStockSummary;
const row=(key,t,w,l,unit,qty,committedQty,freeQty,grade='AAA')=>({key,t,w,l,unit,qty,committedQty,freeQty,grade,d90:qty,d180:0,d270:0,d360:0,dOver:0,baseQty:qty});
const rows=[row('one',1.6,1220,2440,'sheet',12,4,8),row('rotated',1.6,2440,1220,'sheet',8,3,5),row('near',1.6,1200,2400,'sheet',40,0,40),row('piece',1.6,25,2000,'strip',600,100,500),row('only-stock',5.5,1220,2440,'sheet',40,0,40,'F'),row('empty',6,1100,1700,'sheet',0,0,0,'A')];
const model=(rs=rows)=>api.buildModel({revision:10,report:{reportDate:'2031-01-09'},rows:rs,sellablePlan:{reportDate:'2030-12-30'}},r=>({eq:r.qty*r.w*r.l/(1220*2440)*r.t/2.5,price:0,value:0,freeValue:0,curr:'THB'}));
test('groups identical real sizes only within grade/thickness/unit, includes retained zero and free-only specs',()=>{
 const m=model(),grade=m.thicknessGrades.find(([t])=>t==='1.6')[1][0][1],actual=api.buildNativeSizes(m,'1.6','AAA',grade);
 assert.deepEqual(Array.from(actual,s=>[s.w,s.l,s.unit,s.totals.qty,s.totals.freeQty]),[[25,2000,'strip',600,500],[1200,2400,'sheet',40,40],[1220,2440,'sheet',20,13]]);
 const markup=api.renderHTML(m);assert.match(markup,/data-warehouse-thickness-table/);assert.match(markup,/data-thickness-parent="5.5"/);assert.match(markup,/data-thickness-parent="6"/);assert.match(markup,/class="ss-size-detail-row" id="ss-sizes-1_6-0" hidden/);
 assert.match(markup,/เทียบ Physical ทั้งคลัง · แผ่น 100">60%/);
 assert.match(markup,/เทียบ Physical ทั้งคลัง · ชิ้นไม้แถบ 600">100%/);
 assert.ok(!markup.includes('NaN%'));
 grade.byUnit.strip.freeQty++;
 assert.equal(api.buildNativeSizes(m,'1.6','AAA',grade),null);
});
test('zero unit denominator is unknown, malformed units and duplicate keys cannot be silently lost',()=>{
 const html=api.renderHTML(model([rows.at(-1)]));
 assert.match(html,/เทียบ Physical ทั้งคลัง · แผ่น 0">—/);
 assert.doesNotMatch(html,/เทียบ Physical ทั้งคลัง · แผ่น 0">(?:NaN|Infinity|0)%/);
 assert.throws(()=>model([rows[0],rows[0]]));assert.throws(()=>model([{...rows[0],unit:'unknown'}]));
});
test('Free bridge summary matches full immutable saved warehouse incl strips, separate from selected sales month',()=>{
 const saved=JSON.stringify(rows),m=model(),s=api.buildSavedFreeSummary(m);assert.equal(s.reportDate,'2031-01-09');assert.equal(s.planReportDate,'2030-12-30');assert.equal(s.sheet,93);assert.equal(s.strip,500);
 const eq=rows.reduce((a,r)=>a+r.freeQty*r.w*r.l/(1220*2440)*r.t/2.5,0);
 assert.ok(Math.abs(s.equivalent25-eq)<1e-8);assert.equal(api.buildSavedFreeSummary(null),null);assert.equal(JSON.stringify(rows),saved);
});
test('exact-size disclosure click toggles only the selected grade, persists its open state during rendering, leaves an unrelated draft intact',()=>{
 const listeners=[],panel={hidden:true},draft={value:'synthetic unsaved'},marker={textContent:''};
 const root={addEventListener(type,cb){if(type==='click')listeners.push(cb);},querySelector(sel){return sel==='#ss-sizes-1_6-0'?panel:null;}};
 const w={AAFOrderHeader:header};
 vm.runInNewContext(readFileSync(new URL('../stock_summary.js',import.meta.url),'utf8'),{window:w,document:{getElementById:()=>root,createElement:()=>({}),head:{append(){}}}});
 const attrs={'aria-controls':'ss-sizes-1_6-0','aria-expanded':'false'},button={dataset:{sizeGrade:'["1.6","AAA"]'},getAttribute:k=>attrs[k],setAttribute:(k,v)=>attrs[k]=v,querySelector:()=>marker,closest:q=>q==='[data-size-grade]'?button:null};
 const click=()=>listeners.forEach(fn=>fn({target:button}));
 click();assert.equal(panel.hidden,false);assert.equal(attrs['aria-expanded'],'true');assert.equal(marker.textContent,'▾');
 let rendered=w.AAFStockSummary.renderHTML(model());assert.match(rendered,/class="ss-size-detail-row" id="ss-sizes-1_6-0">/);assert.match(rendered,/class="ss-size-detail-row" id="ss-sizes-5_5-0" hidden/);
 click();assert.equal(panel.hidden,true);assert.equal(attrs['aria-expanded'],'false');assert.equal(marker.textContent,'▸');
 assert.equal(draft.value,'synthetic unsaved');
});
