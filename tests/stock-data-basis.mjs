import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url),header=require('../stock_order_header.js');
const window={AAFOrderHeader:header};
vm.runInNewContext(readFileSync(new URL('../stock_summary.js',import.meta.url),'utf8'),{window,document:{getElementById:()=>null,createElement:()=>({}),head:{append(){}}}});
const summary=window.AAFStockSummary;
const clone=value=>JSON.parse(JSON.stringify(value));
function fixture(){
  const row=(key,qty,committedQty,freeQty,extra={})=>({key,sku:'SYNTHETIC',desc:'Synthetic only',size:'Normal',w:1220,l:2440,t:2.5,grade:'AAA',unit:'sheet',qty,baseQty:qty,committedQty,freeQty,d90:qty,d180:0,d270:0,d360:0,dOver:0,...extra});
  return {report:{reportDate:'2030-02-12',checksum:'synthetic-stock-hash'},revision:7,
    sellablePlan:{reportDate:'2030-02-10',appliedAt:'2030-02-10T07:00:00Z',checksum:'synthetic-plan-hash',source:{capturedAt:'2030-02-09T23:30:00Z'}},
    rows:[row('sheet-a',100,40,60),row('sheet-b',20,35,0),row('strip',900,300,600,{unit:'strip',w:20,l:1000})]};
}
const calculate=r=>({eq:r.qty*r.w*r.l/(1220*2440)*r.t/2.5,value:0,freeValue:0,price:0,curr:'THB'});
test('cards and both aggregate tables use the same saved rows, totals and native metadata',()=>{
  const data=fixture(),before=clone(data),model=summary.buildModel(data,calculate),warehouse=header.warehouseProjection(model);
  for(const unit of ['sheet','strip']){
    const table=model.total.byUnit[unit];
    assert.equal(warehouse.physical.quantity[unit],table.qty);
    assert.equal(warehouse.free.quantity[unit],table.freeQty);
    assert.equal(warehouse.reservationTotals.demand[unit],table.committedQty);
    assert.equal(warehouse.reservationTotals.allocated[unit],table.reservedInStockQty);
    assert.equal(warehouse.reservationTotals.shortage[unit],table.reservedProductionQty);
    assert.equal(table.committedQty,table.reservedInStockQty+table.reservedProductionQty);
  }
  assert.equal(warehouse.stockReportDate,'2030-02-12');assert.equal(warehouse.planReportDate,'2030-02-10');
  assert.equal(warehouse.planAppliedAt,'2030-02-10T07:00:00Z');assert.equal(warehouse.planCapturedAt,'2030-02-09T23:30:00Z');
  assert.equal(warehouse.stockChecksum,'synthetic-stock-hash');assert.deepEqual(data,before);
  const html=summary.renderHTML(model);
  assert.match(html,/data-saved-reservations-basis/);assert.match(html,/data-reservation-report-date="2030-02-10"/);
  assert.match(html,/จองค้างทุกเดือน/);assert.match(html,/แยกจากยอดขายเดือนนี้/);
  assert.match(header.renderWarehouseBasis(warehouse),/75 แผ่น · ไม้แถบ 300 ชิ้น/);
});
test('missing and malformed plan dates stay unknown rather than borrowing the stock or source capture date',()=>{
  for(const date of [undefined,null,'','2030-02-30','2030-13-01','<script>']){
    const data=fixture();data.sellablePlan.reportDate=date;data.sellablePlan.appliedAt='2030-02-30T01:00:00Z';
    const warehouse=header.warehouseProjection(summary.buildModel(data,calculate));
    assert.equal(warehouse.planReportDate,null);assert.equal(warehouse.planAppliedAt,null);
    assert.match(header.warehouseBasisText(warehouse,'free'),/ฐานจอง รอยืนยันวันที่/);
    assert.doesNotMatch(header.warehouseBasisText(warehouse,'free'),/12 ก\.พ\./);
    assert.match(header.renderWarehouseBasis(warehouse),/ยังไม่ยืนยันเวลาบันทึกจอง/);
  }
});
test('per-spec manual Free exceptions remain visible even when signed differences cancel at the total',()=>{
  const data=fixture();data.rows[0].freeQty=55;data.rows[1].freeQty=5;
  const model=summary.buildModel(data,calculate),warehouse=header.warehouseProjection(model),before=clone(model);
  assert.equal(warehouse.reservationTotals.manualFreeDelta.sheet,0);assert.equal(warehouse.freeReconciliationExceptionCount,2);
  const html=header.renderWarehouseBasis(warehouse);assert.match(html,/ss-data-basis-warning/);
  assert.match(html,/คงค่าที่บันทึก ไม่ล้างส่วนต่าง/);assert.doesNotMatch(html,/Free = Physical/);
  assert.deepEqual(clone(model),before);
});
test('explicit manual override at formula value is still disclosed without rewriting it',()=>{
  const data=fixture();data.rows[0].freeOverride={at:'2030-02-12T00:00:00Z'};
  const warehouse=header.warehouseProjection(summary.buildModel(data,calculate));
  assert.equal(warehouse.manualFreeOverrideCount,1);assert.equal(warehouse.freeReconciliationExceptionCount,0);
  assert.match(header.renderWarehouseBasis(warehouse),/ss-data-basis-warning/);
});
test('unknown allocation totals never become a zero or a calculated replacement for saved Free',()=>{
  const warehouse=header.warehouseProjection(summary.buildModel(fixture(),calculate));warehouse.reservationTotals.demand.sheet=NaN;
  const html=header.renderWarehouseBasis(warehouse);assert.match(html,/ยอดย่อยของบัญชีจองยังตรวจไม่ครบ/);
  assert.doesNotMatch(html,/จองค้างรวม · ทุกเดือน/);assert.equal(warehouse.free.quantity.sheet,60);
  assert.doesNotMatch(html,/Free = Physical/);
  assert.match(header.renderWarehouseBasis(null),/รอยืนยันฐานสต๊อก/);
});
test('basis disclosure never contains editable fields or network/storage/write entrypoints',()=>{
  const html=header.renderWarehouseBasis(header.warehouseProjection(summary.buildModel(fixture(),calculate)));
  assert.doesNotMatch(html,/<(?:input|select|textarea|form)\b|onclick=|onchange=/);
  assert.doesNotMatch(header.renderWarehouseBasis.toString(),/\b(?:fetch|localStorage|sessionStorage|setDoc|updateDoc)\b/);
  assert.doesNotMatch(html,/<details[^>]*\sopen(?:\s|>)/);
});
