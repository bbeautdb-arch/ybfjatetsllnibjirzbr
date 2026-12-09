import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {createSales04Workspace}=createRequire(import.meta.url)('../stock_sales04_workspace.js');
class El{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.events={};this.attrs={};this.dataset={};this.hidden=false;this.isConnected=true;}
  append(...nodes){for(const n of nodes){n.remove();this.children.push(n);n.parentElement=this;}}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(c=>c!==this);this.parentElement=null;}
  closest(s){if(s.startsWith('[hidden]'))return this.hidden?this:(this.parentElement?.closest(s)||null);return this.matches?.[s]||null;}
  contains(n){return this===n||this.children.some(c=>c.contains(n));}
  setAttribute(k,v){this.attrs[k]=v;}getAttribute(k){return this.attrs[k];}hasAttribute(k){return k in this.attrs;}
  addEventListener(k,fn){this.events[k]=fn;}removeEventListener(k,fn){if(this.events[k]===fn)delete this.events[k];}
  querySelector(s){return this.by?.[s]||null;}querySelectorAll(){return [];}
  focus(opt){this.focused=opt;}scrollIntoView(opt){this.scrolled=opt;}click(){this.events.click?.({target:this});}
}
function surface(){
  const doc={createElement:s=>new El(s)},h=new El('main'),hero=new El('header'),cards=new El('section');
  const destinations=['[data-stock-card="physical"]','[data-warehouse-thickness-table]','[data-aging-projection]','#stock-mail-prices','#stock-order-review-host'];
  h.by={'.ss-hero':hero,'.ss-kpis':cards,...Object.fromEntries(destinations.map(s=>[s,new El('section')]))};h.append(...Object.values(h.by));
  const app=createSales04Workspace({document:doc});return {app,h,hero,destinations};
}
test('Sales04 does not render controls for unverified or owner sessions; saved warehouse navigation never needs an owner frame',()=>{
  const {app,h,hero,destinations}=surface();
  for(const value of [null,{salesView:false,revision:9},{salesView:true,revision:'9'}]){app.bind(value);app.restore(h);assert.equal(hero.children.length,0);}
  app.bind({salesView:true,revision:9,reportDate:'2026-12-07'});app.restore(h);
  const nav=hero.children[0],[title,buttons,status]=nav.children;
  assert.match(title.children[2].textContent,/2026-12-07.*ไม่ใช่ข้อมูลสด/);assert.equal(buttons.children.length,destinations.length);
  for(const [i,s] of destinations.entries()){buttons.children[i].click();assert.equal(h.by[s].scrolled.block,'start',s);assert.equal(h.by[s].focused.preventScroll,true);}
  h.by['#stock-mail-prices'].hidden=true;buttons.children[3].click();assert.equal(status.hidden,false);assert.match(status.textContent,/ยังไม่มีส่วนนี้/);
  app.restore(h);assert.equal(hero.children.length,1);
  app.clear();assert.equal(hero.children.length,0);assert.equal(h.events.click,undefined);
});
test('Sales04 revision changes retain exactly one navigator and never substitute another report date',()=>{
  const {app,h,hero}=surface();app.bind({salesView:true,revision:1,reportDate:'2026-12-07'});app.restore(h);const nav=hero.children[0];
  app.bind({salesView:true,revision:2,reportDate:null});app.restore(h);assert.equal(hero.children[0],nav);assert.match(nav.children[0].children[2].textContent,/ยังไม่มีวันที่/);
  app.bind({salesView:false,revision:2});app.restore(h);assert.equal(hero.children.length,0);
});
