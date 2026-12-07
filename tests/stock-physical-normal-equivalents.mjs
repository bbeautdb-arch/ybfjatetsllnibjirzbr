import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url),api=require('../stock_order_header.js');
const copy=value=>structuredClone(value);
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<=Math.max(1e-12,Math.abs(expected)*1e-12),`${actual} != ${expected}`);
const format=value=>value>0&&value<0.005?'&lt; 0.01':value.toLocaleString('th-TH',{maximumFractionDigits:2});
const row=(key,w,l,t,qty,grade='AAA',unit='sheet')=>({key,w,l,t,qty,freeQty:qty,committedQty:0,grade,unit});
const fixture=()=>({reportDate:'2030-01-02',revision:'7',rows:[
  row('normal-aaa',1220,2440,1.6,10),row('normal-b-reversed',2440,1220,3,7,'B'),
  row('allocation-alias',1200,2400,2.5,11),row('allocation-alias-reversed',2400,1200,4.5,5,'F'),
  row('small-sheet',944,896,3,3,'A'),row('strip-aaa',30,2000,2.5,220,'AAA','strip'),
  row('literal-size-still-strip',1220,2440,2.5,2,'B','strip')
]});
function section(html,attribute,value){
  const marker=`${attribute}="${value}"`,at=html.indexOf(marker);assert.notEqual(at,-1,`missing ${marker}`);
  const start=html.lastIndexOf('<div',at),tags=/<\/?div\b[^>]*>/g;tags.lastIndex=start;let depth=0,match;
  while((match=tags.exec(html))){depth+=match[0].startsWith('</')?-1:1;if(depth===0)return html.slice(start,tags.lastIndex);}
  assert.fail(`unclosed ${marker}`);
}
const physicalHTML=projected=>section(api.render(null,new Set(),projected),'data-stock-card','physical');
const equivalentHTML=(html,basis)=>section(html,'data-physical-equivalent',basis);
const groupHTML=(html,kind)=>section(html,'data-physical-equivalent-group',kind);

test('both Physical equivalent breakdowns explicitly show normal, nonstandard and strip subtotals',()=>{
  const projected=api.warehouseProjection(fixture()),html=physicalHTML(projected),groups=projected.physical.composition.groups;
  for(const [basis,field]of [['area','eq4x8'],['volume','eq25']]){
    const breakdown=equivalentHTML(html,basis);
    assert.match(breakdown,new RegExp(`<b>${format(projected.physical[field])} แผ่นเทียบ</b>`));
    for(const kind of ['normal','nonstandard','strip']){
      const subtotal=groupHTML(breakdown,kind);
      assert.ok(subtotal.includes(`<b>${format(groups[kind][field])} แผ่นเทียบ</b>`),`${basis}/${kind} should use its own subtotal`);
    }
    assert.match(groupHTML(breakdown,'normal'),/เฉพาะไม้ขนาดปกติ 1220×2440/);
    assert.match(groupHTML(breakdown,'nonstandard'),/เฉพาะที่ไม่ใช่ขนาดปกติ/);
    assert.match(groupHTML(breakdown,'strip'),/เฉพาะไม้แถบ/);
  }
});

test('normal means literal 1220×2440 including reversed axes; allocation-only 1200×2400 stays nonstandard',()=>{
  const model=fixture(),c=api.physicalComposition(model.rows);
  assert.equal(c.status,'verified-quantities');assert.equal(c.groups.normal.quantity,17);
  assert.equal(c.groups.nonstandard.quantity,19);assert.equal(c.groups.strip.quantity,222);
  assert.equal(c.quantity.sheet,36);assert.equal(c.quantity.strip,222);
  assert.deepEqual(c.groups.normal.grades.map(g=>g.grade),['AAA','B']);
  for(const grade of c.groups.normal.grades)for(const item of grade.items)assert.deepEqual([item.w,item.l],[1220,2440]);
  const aliases=c.groups.nonstandard.grades.flatMap(g=>g.items).filter(item=>item.w===1200&&item.l===2400);
  assert.equal(aliases.reduce((sum,item)=>sum+item.quantity,0),16);
  near(c.groups.nonstandard.eq4x8,16*1200*2400/(1220*2440)+3*944*896/(1220*2440));
});

test('strip identity wins even at literal normal-sheet dimensions and never inflates normal subtotal',()=>{
  const stock={reportDate:'2030-01-02',revision:'7',rows:[row('only-strip',2440,1220,3,5,'AAA','strip')]};
  const projected=api.warehouseProjection(stock),c=projected.physical.composition,html=physicalHTML(projected);
  assert.equal(c.groups.normal.quantity,0);assert.equal(c.groups.normal.eq4x8,0);assert.equal(c.groups.normal.eq25,0);
  assert.equal(c.quantity.sheet,0);assert.equal(c.quantity.strip,5);assert.equal(c.groups.strip.eq4x8,5);assert.equal(c.groups.strip.eq25,6);
  for(const [basis,value]of [['area',5],['volume',6]]){
    assert.match(groupHTML(equivalentHTML(html,basis),'normal'),/<b>0 แผ่นเทียบ<\/b>/);
    assert.ok(groupHTML(equivalentHTML(html,basis),'strip').includes(`<b>${value} แผ่นเทียบ</b>`));
  }
});

test('the three exact subtotals conserve original area and 2.5 equivalents before presentation rounding',()=>{
  const stock=fixture();stock.rows.push(row('tiny-normal-aaa',1220,2440,2.5,0.004),row('tiny-normal-b',2440,1220,2.5,0.004,'B'));
  const projected=api.warehouseProjection(stock),c=projected.physical.composition;
  const rawArea=stock.rows.reduce((sum,r)=>sum+r.qty*r.w*r.l/(1220*2440),0);
  const rawVolume=stock.rows.reduce((sum,r)=>sum+r.qty*r.w*r.l/(1220*2440)*r.t/2.5,0);
  near(c.groups.normal.eq4x8,17.008);near(c.groups.normal.eq25,14.808);
  for(const [field,raw]of [['eq4x8',rawArea],['eq25',rawVolume]]){
    near(c[field],raw);near(projected.physical[field],raw);
    near(Object.values(c.groups).reduce((sum,g)=>sum+g[field],0),raw);
    for(const group of Object.values(c.groups))near(group.grades.reduce((sum,g)=>sum+g[field],0)+group.unknownGrade[field],group[field]);
  }
  assert.notEqual(c.groups.normal.eq4x8,Number(c.groups.normal.eq4x8.toFixed(2)),'the stored subtotal must not be rounded to the displayed value');
});

test('normal grade labels use each equivalent basis, not original sheet counts for 2.5',()=>{
  const html=physicalHTML(api.warehouseProjection(fixture()));
  const area=groupHTML(equivalentHTML(html,'area'),'normal'),volume=groupHTML(equivalentHTML(html,'volume'),'normal');
  assert.match(area,/data-grade-quantity-basis="equivalent"/);
  assert.match(area,/data-physical-grade="AAA">AAA 10 แผ่นเทียบ/);assert.match(area,/data-physical-grade="B">B 7 แผ่นเทียบ/);
  assert.match(volume,/data-physical-grade="AAA">AAA 6\.4 แผ่นเทียบ/);assert.match(volume,/data-physical-grade="B">B 8\.4 แผ่นเทียบ/);
  assert.doesNotMatch(volume,/data-physical-grade="F"/);
});

test('missing grade remains an explicit unknown-grade subtotal instead of disappearing or becoming AAA',()=>{
  const stock={reportDate:'2030-01-02',revision:'7',rows:[row('unknown-grade',1220,2440,3,5,'')]};
  const projected=api.warehouseProjection(stock),c=projected.physical.composition;
  assert.equal(c.gradesComplete,false);assert.equal(c.groups.normal.grades.length,0);
  assert.equal(c.groups.normal.unknownGrade.eq4x8,5);assert.equal(c.groups.normal.unknownGrade.eq25,6);
  for(const [basis,value]of [['area',5],['volume',6]]){
    const normal=groupHTML(equivalentHTML(physicalHTML(projected),basis),'normal');
    assert.ok(normal.includes(`ยังไม่ระบุเกรด ${value} แผ่นเทียบ · รอตรวจ`));assert.doesNotMatch(normal,/data-physical-grade="AAA"/);
  }
});

test('verified zero normal stock displays zero in both breakdowns even when other sheets exist',()=>{
  const stock={reportDate:'2030-01-02',revision:'7',rows:[row('nonstandard-only',1200,2400,2.5,11)]};
  const projected=api.warehouseProjection(stock),html=physicalHTML(projected);
  assert.equal(projected.physical.composition.groups.normal.quantity,0);
  for(const basis of ['area','volume']){
    const normal=groupHTML(equivalentHTML(html,basis),'normal');assert.match(normal,/<b>0 แผ่นเทียบ<\/b>/);assert.doesNotMatch(normal,/รอตรวจ|NaN/);
  }
});

test('unverified or mismatched composition does not fabricate a normal zero subtotal',()=>{
  for(const invalidate of [p=>{delete p.composition;},p=>{p.composition={status:'pending',reason:'synthetic invalid composition'};},p=>{p.composition.eq25+=1;},p=>{p.composition.quantity.sheet+=1;}]){
    const projected=api.warehouseProjection(fixture());invalidate(projected.physical);
    const html=physicalHTML(projected);assert.match(html,/ยังแยกขนาด|ไม่เติมยอดส่วนย่อยเป็น 0/);
    for(const basis of ['area','volume'])assert.doesNotMatch(equivalentHTML(html,basis),/data-physical-equivalent-group=/);
  }
  assert.equal(api.physicalComposition([row('invalid',0,2440,2.5,1)]).status,'pending');
  assert.equal(api.physicalComposition([row('invalid-unit',1220,2440,2.5,1,'AAA','unknown')]).status,'pending');
});

test('building, rendering and expanding normal equivalents does not mutate saved rows, Physical or Free',()=>{
  const stock=fixture(),before=copy(stock),projected=api.warehouseProjection(stock),projectionBefore=copy(projected);
  api.physicalComposition(stock.rows);physicalHTML(projected);api.render(null,new Set(['physical','free']),projected);
  assert.deepEqual(stock,before);assert.deepEqual(projected,projectionBefore);
});
