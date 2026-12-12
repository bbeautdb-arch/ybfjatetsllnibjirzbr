// Synthetic, no network. The two real GH components and native subscriber run
// in one harness; an optional local checkout exercises the real protected calculator too.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import vm from 'node:vm';
import {createSales04Native} from '../stock_sales04_native.js';
const load=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8'),tick=()=>new Promise(r=>setImmediate(r));
const initial=Date.parse('2026-12-20T10:00Z'),month='2026-12';
class Elem{
 constructor(tag){this.tag=tag;this.children=[];this.data='';this.dataset={};this.attrib={};this.events={};this.value='';}
 set textContent(v){this.data=String(v);this.children=[];}get textContent(){return this.data+this.children.map(c=>c.textContent).join('');}
 append(...nodes){for(const n of nodes){if(n.tag==='#fragment'){this.append(...n.children);continue;}n.parent=this;this.children.push(n);}}
 replaceChildren(...n){this.children=[];this.data='';this.append(...n);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}
 setAttribute(k,v){this.attrib[k]=v;}
 addEventListener(t,fn){(this.events[t]||=[]).push(fn);}
 async fire(t){for(const f of this.events[t]||[])await f({preventDefault(){}});}
 find(predicate){if(predicate(this))return this;for(const c of this.children){const hit=c.find(predicate);if(hit)return hit;}}
 querySelector(tag){return this.find(e=>e.tag===tag);}focus(){this.focused=true;}scrollIntoView(){this.scrolled=true;}
}
function harness({logic,deny=false,real=false,gateDelay=null}={}){
 let time=initial,key='scoped-stock-test',gateDenied=deny;
 const win=new EventTarget(),doc=new EventTarget(),slot=new Elem('div'),states=[],requests=[],timers=new Map(),gates=[],connections=[],watch=[],ignored=[];
 doc.visibilityState='visible';doc.createElement=tag=>new Elem(tag);doc.createDocumentFragment=()=>new Elem('#fragment');
 doc.getElementById=id=>id==='stock-sales04-meeting-slot'?slot:null;
 Object.assign(win,{document:doc,navigator:{onLine:true},AAFStockAccess:{token:()=>key},
  setInterval(fn){timers.set(fn,1);return fn;},clearInterval(fn){timers.delete(fn);},
  setTimeout(fn){ignored.push(fn);return fn;},clearTimeout(){},
  async fetch(url,opts){const view=new URL(url).searchParams.get('view');requests.push({view,opts});
    if(view==='sales04MeetingAccess'){if(gateDelay)await gateDelay();return{ok:!gateDenied,status:gateDenied?403:200,json:async()=>({ok:true,version:1,revision:7,reportDate:'2026-12-19'})};}
    return {ok:true,headers:{get:()=> 'text/javascript; charset=utf-8'},text:async()=> '// protected read-only fixture'};}});
 class Clock extends Date{static now(){return time;}}
 const nums=(s=0)=>({sheets:s,strips:0,equivalent25:s,orders:1,customers:1,originalItems:1});
 const row=(d,id)=>({document:d.piNo||null,invoice:null,category:id,customer:d.customerName,unit:'sheet',quantity:d.sheets,equivalent25:d.sheets,thicknessMm:2.5,grade:'AAA',widthMm:1220,lengthMm:2440,goodsStatus:'พร้อมโหลด',etd:d.etdLoad||null});
 logic??={getParents:()=>[],readMeetingProjection(x){const [a,b]=x.deals;
   const totals={state:'ready',month:x.month,capturedAt:x.capturedAt,groups:{confirmed:nums(a?.sheets),negotiation:nums(b?.sheets)}};
   return {totals,meeting:{month:x.month,capturedAt:x.capturedAt,rows:[a&&row(a,'waiting'),b&&row(b,'negotiation')].filter(Boolean)}};}};
 const good={fromCache:false,hasPendingWrites:false},snap=(rows,metadata=good)=>({metadata,docs:rows.map(item=>({id:item.id,data:()=>item}))}),document=data=>({metadata:good,exists:()=>true,data:()=>data});
 const identity={uid:'source-test',getIdTokenResult:async()=>({expirationTime:new Date(time+3600000).toISOString()})};
 let nativeAuth;
 const sdk={initializeApp:()=>({}),deleteApp:()=>{},inMemoryPersistence:1,memoryLocalCache:()=>({}),initializeFirestore:()=>({}),
  initializeAuth:()=>nativeAuth={currentUser:null},signInWithEmailAndPassword:async(_a,_e,_p)=>{nativeAuth.currentUser=identity;return {user:identity};},
  onAuthStateChanged:()=>()=>{},getDocFromServer:async()=>document({role:'sales'}),doc:(_,c,id)=>c+'/'+id,collection:(_,c)=>c,where:(key,op,v)=>[key,op,v].join('|'),query:(c,cond)=>c+'/'+cond,
  onSnapshot(ref,_opt,fn,error){const sub={ref,fn,error,off:false};watch.push(sub);return ()=>sub.off=true;}};
 const native=createSales04Native({libraries:async()=>sdk,env:win,now:()=>time});
 const nativeModule={async openSales04Native(args){connections.push(args);return real?native(args):{close(){}};}};
 const context={window:win,document:doc,Intl,Date:Clock,AbortController,Blob,URL,
  loadTestModule:async name=>name==='native'?nativeModule:logic};
 // VM dynamic imports are replaced only at the exact two import sites; all
 // gate, candidate, projection, cleanup, month, form and rendering code is real.
 const original=load('stock_sales04_feed.js');
 const wired=original.replace('import(moduleURL)','loadTestModule("logic")').replace(/import\('\.\/stock_sales04_native\.js[^']*'\)/,'loadTestModule("native")');
 assert.equal((wired.match(/loadTestModule\(/g)||[]).length,2);
 const realm=vm.createContext(context);vm.runInContext(load('stock_sales04_meeting_ui.js'),realm);vm.runInContext(wired,realm);
 const feed=win.AAFSales04Feed;feed.subscribe(s=>states.push(s));
 const setAccess=()=>feed.setAccess({salesView:true,revision:7,reportDate:'2026-12-19'});
 const sign=async()=>{const form=slot.querySelector('form');form.children[0].value='test@example.test';form.children[1].value='synthetic-password';const promise=form.fire('submit');assert.equal(form.children[1].value,'');await promise;};
 const fakeDeals=()=>['waiting','negotiation'].map((id,i)=>({id,month,docType:'QT',piNo:i?'':'PI-SYN',currency:'THB',amountTHB:100,amountFC:100,payTerm:'TT',ownerName:'SYNTHETIC SELLER',customerName:i?'Synthetic B':'Synthetic A',salesStatus:i?'negotiating':'booked',moneyStatus:'waiting',goodsStatus:'ready',etdLoad:i?null:'2026-12-25',sheets:i?15:25,sheets25:i?15:25,containers:1,items:[{width:1220,length:2440,thickness:2.5,grade:'AAA',containers:1,sheetsPerCont:i?15:25,unit:'sheet',price:100}]}));
 const find=r=>watch.findLast(x=>x.ref===r&&!x.off);
 const publish=async(rows=fakeDeals())=>{find('deals/month|==|'+month).fn(snap(rows));find('forecastLines/month|==|'+month).fn(snap([]));find('settings/general').fn(document({}));await tick();};
 return {win,doc,slot,feed,states,requests,timers,connections,watch,setAccess,sign,fakeDeals,find,snap,publish,logic,
  get last(){return states.at(-1);},get body(){
    // The direct Stock layout has one table per category. Assert every
    // rendered product row, not just the first visible category.
    const all=n=>n.tag==='tbody'?n.children:n.children.flatMap(all);
    const children=all(slot);return {children,textContent:children.map(c=>c.textContent).join('')};
  },setKey:v=>key=v,setDeny:v=>gateDenied=v,advance:n=>time+=n};
}
test('both independent authorizations required, no rows/zero on missing source; no portal or source password ever sent to stock server',async()=>{
 const h=harness({deny:true});assert.ok(!h.slot.querySelector('form'));h.setAccess();assert.equal(h.body.children.length,0);assert.equal(h.last.groups,null);
 await h.sign();assert.equal(h.connections.length,0);assert.equal(h.requests.length,1);
 assert.equal(h.last.state,'pending');h.setDeny(false);await h.sign();assert.equal(h.connections.length,1);assert.equal(h.last.groups,null);
 for(const {opts}of h.requests){assert.equal(opts.method,undefined);assert.equal(opts.body,undefined);assert.equal(opts.cache,'no-store');assert.equal(opts.credentials,'omit');assert.ok(!JSON.stringify(opts).includes('synthetic-password'));}
 assert.deepEqual(h.requests.map(x=>x.view),['sales04MeetingAccess','sales04MeetingAccess','sales04MeetingModule']);
 h.feed.clear();
});
test('paired native aggregate & meeting source show real customer rows, group navigation, blank ETD, and stale-row invalidation upon offline/clear',async()=>{
 const h=harness({real:true});h.setAccess();await h.sign();await h.publish();assert.equal(h.last.state,'live');assert.equal(h.last.groups.confirmed.sheets,25);assert.equal(h.last.groups.negotiation.sheets,15);
 assert.equal(h.body.children.length,2);assert.equal(h.feed.openCategory('waiting'),true);assert.match(h.body.textContent,/Synthetic A/);assert.doesNotMatch(h.body.textContent,/Synthetic B/);
 assert.equal(h.feed.openCategory('negotiation'),true);assert.match(h.body.textContent,/Synthetic B/);assert.doesNotMatch(h.body.textContent,/ETD|null|Invalid Date/);
 h.win.navigator.onLine=false;h.win.dispatchEvent(new Event('offline'));assert.equal(h.last.groups,null);assert.equal(h.body.children.length,0);assert.equal(h.feed.openCategory('waiting'),false);
 h.win.navigator.onLine=true;h.win.dispatchEvent(new Event('online'));await tick();await h.publish([]);assert.equal(h.last.state,'live');assert.equal(h.body.children.length,0);
 h.find('deals/month|==|'+month).error({code:'permission-denied'});assert.equal(h.last.state,'pending');assert.equal(h.last.groups,null);assert.equal(h.body.children.length,0);
 h.feed.clear();assert.equal(h.slot.hidden,true);assert.equal(h.slot.children.length,0);assert.ok(h.watch.every(s=>s.off));
});
test('both external card jumps show the entire category from the top without changing the source or the totals',async()=>{
 const h=harness({real:true});h.setAccess();await h.sign();await h.publish();
 const search=h.slot.find(n=>n.type==='search'),scroll=h.slot.find(n=>n.className==='s04-scroll');
 const prior=h.last,reads=h.requests.length;
 for(const [filter,category,customer] of [['Synthetic A','negotiation','Synthetic B'],['Synthetic B','waiting','Synthetic A']]){
  search.value=filter;await search.fire('input');scroll.scrollTop=265;
  assert.equal(h.feed.openCategory(category),true);assert.equal(search.value,'');assert.equal(scroll.scrollTop,0);
  assert.equal(h.body.children.length,1);assert.ok(h.body.textContent.includes(customer));assert.equal(h.last,prior);
 }
 assert.equal(h.requests.length,reads);h.feed.clear();
});
test('brief outage hides rows until both authorizations and fresh snapshots recover, while denial stops the session',async()=>{
 const h=harness({real:true});h.setAccess();await h.sign();await h.publish();
 const beat=()=>Promise.all([...h.timers.keys()].map(fn=>fn()));
 const fetch=h.win.fetch,old=h.find('deals/month|==|'+month).fn;
 h.win.fetch=async()=>({ok:false,status:503});h.advance(30000);await beat();
 assert.equal(h.last.groups,null);assert.equal(h.body.children.length,0);assert.equal(h.last.connected,true);
 h.win.dispatchEvent(new Event('online'));await tick();assert.ok(!h.find('deals/month|==|'+month));
 old(h.snap(h.fakeDeals()));await tick();assert.equal(h.last.groups,null);
 h.win.fetch=fetch;h.advance(30000);await beat();await tick();assert.equal(h.last.groups,null);
 const changed=h.fakeDeals();changed[0].sheets=38;await h.publish(changed);
 assert.equal(h.last.groups.confirmed.sheets,38);assert.equal(h.connections.length,1);
 h.setDeny(true);await beat();assert.equal(h.last.groups,null);assert.equal(h.timers.size,0);
 assert.match(h.last.reason,/หมดอายุ/);assert.equal(h.body.children.length,0);h.feed.clear();
});
test('unmatched capture cannot paint a meeting, and callbacks from a reconnected or cleared source cannot replay a candidate',async()=>{
 const h=harness();h.setAccess();await h.sign();const first=h.connections[0],input={month,capturedAt:'2026-12-20T10:00:00.000Z',deals:h.fakeDeals()};
 const t=first.readMonthlyTotals(input);first.onState({status:'live',totals:{...t,capturedAt:'2026-12-20T09:59:59.000Z'}});assert.equal(h.body.children.length,0);
 first.onState({status:'live',totals:t});assert.equal(h.last.groups,null);
 await h.sign();const second=h.connections[1];first.onState({status:'live',totals:first.readMonthlyTotals(input)});assert.equal(h.last.groups,null);
 second.onState({status:'live',totals:second.readMonthlyTotals(input)});assert.equal(h.body.children.length,2);
 h.feed.clear();second.onState({status:'live',totals:t});assert.equal(h.slot.hidden,true);assert.equal(h.last.groups,null);
});
test('expired stock authority or month rollover clears confirmed rows even if native session still responds',async()=>{
 for(const mutate of [h=>h.setKey('different-stock-account'),h=>h.advance(96_000),h=>h.advance(16*86400000),h=>h.setDeny(true)]){
  const h=harness({real:true});h.setAccess();await h.sign();await h.publish();assert.equal(h.body.children.length,2);
  mutate(h);await Promise.all([...h.timers.keys()].map(fn=>fn()));assert.equal(h.last.groups,null);assert.equal(h.body.children.length,0);
  assert.equal(h.feed.openCategory('negotiation'),false);h.feed.clear();
 }
});
test('stock clear while first authority check is in flight must never start old native login',async()=>{
 let start;const wait=new Promise(r=>start=r),h=harness({gateDelay:()=>wait});h.setAccess();const p=h.sign();h.feed.clear();start();await p;
 assert.equal(h.connections.length,0);assert.equal(h.slot.hidden,true);assert.equal(h.last.groups,null);
});
const realCalcDir=process.env.AAF_TEST_SALES04_MODEL_DIR;
test('protected canonical calculator + native subscriber + GH UI: actual meeting groups agree without access to any production system',{skip:!realCalcDir},async()=>{
 const base=pathToFileURL(resolve(realCalcDir)+'/');
 const [adapter,{createSalesMonthDashboardModel},{createSalesMonthStockCardProjection},{createSales04Reader}]=await Promise.all(['sales-month-source-adapter.mjs','sales-month-dashboard-model.mjs','sales-month-stock-card-projection.mjs','sales04-calculator.mjs'].map(p=>import(new URL(p,base))));
 const reader=createSales04Reader(adapter,createSalesMonthDashboardModel(),createSalesMonthStockCardProjection(null)),h=harness({real:true,logic:{...reader,readMeetingProjection:x=>reader.readMeetingProjection({...x,now:initial})}});
 h.setAccess();await h.sign();await h.publish();
 assert.ok(['live','partial'].includes(h.last.state));assert.equal(h.last.groups.confirmed.sheets,25);assert.equal(h.last.groups.negotiation.sheets,15);
 assert.ok(h.feed.openCategory('waiting'));assert.match(h.body.textContent,/Synthetic A/);assert.ok(h.feed.openCategory('negotiation'));assert.match(h.body.textContent,/Synthetic B/);
 h.feed.clear();
});
