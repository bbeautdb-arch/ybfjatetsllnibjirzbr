import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {createSales04Workspace}=createRequire(import.meta.url)('../stock_sales04_workspace.js');
class El{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.events={};this.attrs={};this.dataset={};this.hidden=false;this.isConnected=true;}
  append(...nodes){for(const n of nodes){n.remove();this.children.push(n);n.parentElement=this;}}
  replaceChildren(...nodes){for(const old of [...this.children])old.remove();this.append(...nodes);}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(c=>c!==this);this.parentElement=null;}
  closest(s){if(s.startsWith('[hidden]'))return this.hidden?this:(this.parentElement?.closest(s)||null);return this.matches?.[s]||null;}
  contains(n){return this===n||this.children.some(c=>c.contains(n));}
  setAttribute(k,v){this.attrs[k]=v;}getAttribute(k){return this.attrs[k];}hasAttribute(k){return k in this.attrs;}
  addEventListener(k,fn){this.events[k]=fn;}removeEventListener(k,fn){if(this.events[k]===fn)delete this.events[k];}
  querySelector(s){
    if(this.by?.[s])return this.by[s];
    for(const child of this.children){
      if(s[0]==='.'&&child.className?.split(' ').includes(s.slice(1)))return child;
      const match=child.querySelector(s);if(match)return match;
    }
    return null;
  }
  querySelectorAll(){return [];}
  focus(opt){this.focused=opt;}scrollIntoView(opt){this.scrolled=opt;}click(){this.events.click?.({target:this});}
}
function surface(env={}){
  const doc={createElement:s=>new El(s)},h=new El('main'),hero=new El('header'),cards=new El('section');
  const destinations=['[data-stock-card="physical"]','[data-warehouse-thickness-table]','[data-aging-projection]','#stock-mail-prices','#stock-order-review-host'];
  h.by={'.ss-hero':hero,'.ss-kpis':cards,...Object.fromEntries(destinations.map(s=>[s,new El('section')]))};h.append(...Object.values(h.by));
  const sold=new El('div'),reserved=new El('div');cards.append(sold,reserved);cards.by={'[data-stock-card="sold"]':sold,'[data-stock-card="reserved"]':reserved};
  const app=createSales04Workspace({document:doc,...env});return {app,h,hero,cards,sold,reserved,destinations};
}
test('Sales04 does not render controls for unverified or owner sessions; saved warehouse navigation never needs an owner frame',()=>{
  const {app,h,hero,destinations}=surface();
  for(const value of [null,{salesView:false,revision:9},{salesView:true,revision:'9'}]){app.bind(value);app.restore(h);assert.equal(hero.children.length,0);}
  app.bind({salesView:true,revision:9,reportDate:'2026-12-07'});app.restore(h);
  const nav=hero.children[0],[shortcuts,note,status]=nav.children,[title,buttons]=shortcuts.children;
  assert.equal(shortcuts.tagName,'DETAILS');assert.ok(!shortcuts.open);assert.equal(title.tagName,'SUMMARY');
  shortcuts.open=true;
  assert.match(note.textContent,/2026-12-07.*รายงานย้อนหลังแยกจากยอดสด/);assert.equal(buttons.children.length,destinations.length);
  for(const [i,s] of destinations.entries()){buttons.children[i].click();assert.equal(h.by[s].scrolled.block,'start',s);assert.equal(h.by[s].focused.preventScroll,true);}
  h.by['#stock-mail-prices'].hidden=true;buttons.children[3].click();assert.equal(status.hidden,false);assert.match(status.textContent,/ยังไม่มีส่วนนี้/);
  app.restore(h);assert.equal(hero.children.length,1);assert.equal(shortcuts.open,true);
  app.clear();assert.equal(hero.children.length,0);assert.equal(h.events.click,undefined);
});
const text=n=>[n.textContent,...n.children.map(text)].join(' ');
const metrics=(sheets)=>({sheets,strips:40,equivalent25:22.5,orders:2,customers:1,originalItems:3});
function nativeSurface(){
  let clock=Date.parse('2026-12-10T06:00:00Z'),tick,send;
  const logs=[],handlers=[],feed={setAccess(x){logs.push(['access',x]);},mount(x){logs.push(['mount',x]);},clear(){logs.push(['clear']);},
    subscribe(fn){send=fn;handlers.push(fn);return ()=>logs.push(['unsub']);},openCategory(k){logs.push(['open',k]);return {ok:true};}};
  const ui=surface({AAFSales04Feed:feed,Date:{now:()=>clock},setInterval(fn){tick=fn;return 10;},clearInterval(){}});
  return {...ui,logs,handlers,send:(x)=>send(x),clock:t=>{clock=Date.parse(t);tick?.();},publish:()=>send({state:'live',month:'2026-12',capturedAt:'2026-12-10T03:00:00Z',groups:{confirmed:metrics(8123),negotiation:metrics(29)}})};
}
const stock={salesView:true,reportDate:'2026-12-07',revision:7};
test('only a verified sales binding passes the provided warehouse through to its own feed',()=>{
  const u=nativeSurface(),warehouse={revision:stock.revision,reportDate:stock.reportDate,rows:[{qty:19431}]};
  u.app.bind({...stock,warehouse,salesView:false});assert.equal(u.logs.length,0);
  u.app.bind({...stock,warehouse,other:'unrelated'});u.app.restore(u.h);u.publish();
  assert.deepEqual(u.logs[0],['access',{...stock,warehouse}]);assert.equal(u.logs[0][1].warehouse,warehouse);
  assert.doesNotMatch(text(u.cards),/19,431|19431|unrelated/);
});
test('native aggregates replace only existing cards, show units/scope, never show stale finance, and open exact native category',()=>{
  const u=nativeSurface();u.sold.append(Object.assign(new El('b'),{textContent:'archived sales 123456'}));
  u.app.bind(stock);u.app.restore(u.h);assert.doesNotMatch(text(u.sold),/123456/);assert.match(text(u.sold),/เชื่อมบัญชี/);
  assert.deepEqual(u.logs[0],['access',stock]);u.publish();assert.match(text(u.sold),/8,123.*แผ่น.*ไม้แถบ.*40.*22\.5/);assert.match(text(u.reserved),/29.*หน้า 09 สด/);
  assert.equal(u.cards.children.length,2);assert.equal(u.sold.children.length,1);
  u.sold.children[0].children.at(-1).click();u.reserved.children[0].children.at(-1).click();assert.deepEqual(u.logs.filter(r=>r[0]==='open'),[['open','waiting'],['open','negotiation']]);
  const png=u.app.exportSnapshot();assert(png.valid());const clone=new El('div'),s=new El('div'),r=new El('div');clone.by={'[data-stock-card="sold"]':s,'[data-stock-card="reserved"]':r};
  png.paint(clone);assert.match(text(s),/8,123/);assert.equal(s.children[0].children.some(n=>n.tagName==='BUTTON'),false);
  u.send({state:'pending',reason:'สิทธิ์เปลี่ยน'});assert(!png.valid());assert.match(text(u.sold),/สิทธิ์เปลี่ยน/);assert.doesNotMatch(text(u.sold),/8,123/);
});
test('partial, mismatched date, stale binding/late callbacks and Bangkok month rollover never leak prior aggregates',()=>{
  const u=nativeSurface();u.app.bind(stock);u.app.restore(u.h);u.publish();
  const partial={state:'partial',month:'2026-12',capturedAt:'2026-12-10T02:00:00Z',reason:'มีสินค้าขาดขนาด',groups:{confirmed:{...metrics(7),equivalent25:null},negotiation:metrics(0)}};
  u.send(partial);assert.match(text(u.sold),/7.*—.*ยอดบางส่วน.*ขาดขนาด/);assert.doesNotMatch(text(u.sold),/8,123/);
  u.send({...partial,capturedAt:'2026-12-15T02:00:00Z'});assert.match(text(u.sold),/รอยืนยัน/);
  u.app.bind({...stock,revision:8});u.handlers[0](partial);assert.doesNotMatch(text(u.sold),/ขาดขนาด/);
  u.publish();const png=u.app.exportSnapshot();u.clock('2026-12-31T17:00:00Z');assert.doesNotMatch(text(u.sold),/8,123/);assert.equal(png.valid(),false);
  u.app.clear();u.handlers.at(-1)(partial);assert.doesNotMatch(text(u.sold),/ขาดขนาด/);assert.equal(u.logs.at(-1)[0],'clear');
});
test('Sales04 revision changes retain exactly one navigator and never substitute another report date',()=>{
  const {app,h,hero}=surface();app.bind({salesView:true,revision:1,reportDate:'2026-12-07'});app.restore(h);const nav=hero.children[0];
  app.bind({salesView:true,revision:2,reportDate:null});app.restore(h);assert.equal(hero.children[0],nav);assert.match(nav.children[1].textContent,/ยังไม่มีวันที่/);
  app.bind({salesView:false,revision:2});app.restore(h);assert.equal(hero.children.length,0);
});
const part=(sheets,strips,sheetEquivalent25,stripEquivalent25)=>({sheets,strips,sheetEquivalent25,stripEquivalent25,equivalent25:sheetEquivalent25+stripEquivalent25});
function withParts(){
  const breakdown={
    sold:part(105,40,100,0.5),negotiation:part(7,0,5,0),
    loaded:part(60,0,60,0),waiting:part(30,40,25,0.5),confirmed:part(15,0,15,0),pending:part(45,40,40,0.5)
  };
  const group=g=>({sheets:g.sheets,strips:g.strips,equivalent25:g.equivalent25,orders:2,customers:1,originalItems:3});
  return {state:'live',month:'2026-12',capturedAt:'2026-12-10T03:00:00Z',groups:{confirmed:group(breakdown.sold),negotiation:group(breakdown.negotiation)},breakdown};
}
const shownText=n=>n.hidden?'':[n.textContent,...n.children.map(shownText)].join(' ').replace(/\s+/g,' ');
test('same Thai month, split quantities and membership as the Stock view, without passing row fields or finance to cards',()=>{
  const u=nativeSurface();u.app.bind(stock);u.app.restore(u.h);
  const raw=withParts();raw.breakdown.waiting.privateNote='not allowed';raw.breakdown.negotiation.price='not allowed';u.send(raw);
  assert.match(shownText(u.sold),/ขายเดือนนี้ · ยืนยันแล้ว ธันวาคม 2569 · โหลดแล้ว \+ มีเรือแล้ว \+ เปิด PI แล้ว 105 แผ่น ไม้แถบ 40 ชิ้น/);
  assert.match(shownText(u.sold),/100\.5 แผ่นเทียบ จากแผ่น \+ ไม้แถบ 100 \+ 0\.5/);
  assert.match(shownText(u.sold),/โหลดแล้วเดือนนี้ 60 แผ่น ยังไม่โหลดเดือนนี้ · มีเรือ \+ PI 45 แผ่น \+ ไม้แถบ 40 ชิ้น/);
  assert.match(shownText(u.sold),/มีเรือแล้ว 30 แผ่น \+ ไม้แถบ 40 ชิ้น เปิด PI แล้ว 15 แผ่น/);
  assert.match(shownText(u.reserved),/เจรจาจริง · ไม่รวม Forecast ธันวาคม 2569 .*7 แผ่น .*5 แผ่นเทียบ จากแผ่น \+ ไม้แถบ 5 \+ 0/);
  assert.doesNotMatch(text(u.cards),/not allowed/);
  u.sold.querySelector('.ss-card-toggle').click();u.reserved.querySelector('.ss-card-toggle').click();
  assert.deepEqual(u.logs.filter(r=>r[0]==='open'),[['open','waiting'],['open','negotiation']]);
});
test('preserves open details and the four-card toolbar view across a new capture; export has all details without controls',()=>{
  const u=nativeSurface();u.app.bind(stock);u.app.restore(u.h);
  const raw=withParts();u.send(raw);
  const compact=c=>c.querySelector('.ss-card-overview-wrap'),details=c=>c.querySelector('.ss-card-detail-content');
  assert.equal(compact(u.sold).tagName,'DETAILS');assert.ok(details(u.sold).hidden);
  compact(u.sold).open=true;
  for(const card of [u.sold,u.reserved]){details(card).hidden=false;compact(card).hidden=true;}
  raw.capturedAt='2026-12-10T03:00:02Z';u.send(raw);
  assert.equal(details(u.sold).hidden,false);assert.equal(compact(u.sold).open,true);
  assert.match(shownText(u.sold),/เทียบ 2.5 มม. · มีเรือแล้ว 25.5 แผ่นเทียบ/);
  assert.match(shownText(u.reserved),/เทียบ 2.5 มม. · จากไม้แถบ 0 แผ่นเทียบ/);
  for(const card of [u.sold,u.reserved]){details(card).hidden=true;compact(card).hidden=false;}
  const png=u.app.exportSnapshot(),out=surface();png.paint(out.cards);
  assert.match(shownText(out.sold),/มีเรือแล้ว 30 แผ่น .*เปิด PI แล้ว 15 แผ่น/);
  assert.doesNotMatch(text(out.cards),/ในหน้าประชุม/);
  assert.equal(out.sold.querySelector('.ss-card-toggle'),null);
  // Same authoritative headline and timestamp, corrected PI and vessel subtotals.
  raw.breakdown.confirmed.sheets++;raw.breakdown.waiting.sheets--;u.send(raw);
  assert.match(shownText(u.sold),/มีเรือแล้ว 29 แผ่น .*เปิด PI แล้ว 16 แผ่น/);
  assert.equal(png.valid(),false);assert.throws(()=>png.paint(surface().cards),/ข้อมูลหรือสิทธิ์/);
  u.send({state:'pending',reason:'รอตรวจ'});assert.doesNotMatch(text(u.cards),/105|16 แผ่น|29 แผ่น|100\.5/);
});
test('missing values never become zero and inconsistent breakdowns cannot replace canonical totals',()=>{
  const u=nativeSurface();u.app.bind(stock);u.app.restore(u.h);
  const raw=withParts();raw.breakdown.waiting.sheets=null;raw.breakdown.confirmed.strips='9';u.send(raw);
  assert.match(text(u.sold),/มีเรือแล้ว.*— แผ่น.*เปิด PI แล้ว.*15 แผ่น \+ ไม้แถบ — ชิ้น/);
  assert.match(text(u.sold),/ยอดย่อยยังไม่ครบ/);
  for(const mutate of [d=>d.sold.sheets++,d=>d.pending.strips++,d=>d.negotiation.stripEquivalent25++,d=>d.waiting.sheets++]){
    const raw=withParts();mutate(raw.breakdown);u.send(raw);
    assert.match(text(u.sold),/105.*ยอดย่อยไม่ตรง/);assert.doesNotMatch(text(u.sold),/แยกมีเรือ|จากแผ่น \+/);
    assert.match(text(u.reserved),/7.*ยอดย่อยไม่ตรง/);
  }
});
