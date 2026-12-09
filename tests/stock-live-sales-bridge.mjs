import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),{createStockSalesMeeting}=require('../stock_sales_meeting.js');
class Events {
 constructor(){this.events=new Map();}
 addEventListener(type,fn){if(!this.events.has(type))this.events.set(type,new Set());this.events.get(type).add(fn);}
 removeEventListener(type,fn){this.events.get(type)?.delete(fn);}
 fire(type,data={}){for(const fn of this.events.get(type)||[])fn({type,target:this,...data});}
}
class Element extends Events {
 constructor(tag){super();this.tagName=tag.toUpperCase();this.children=[];this.hidden=false;this.className='';this.attributes={};this.textContent='';this.classList={toggle:n=>{const parts=new Set(this.className.split(' ').filter(Boolean));if(parts.has(n))parts.delete(n);else parts.add(n);this.className=[...parts].join(' ');}};}
 setAttribute(key,value){this.attributes[key]=value;}
 removeAttribute(key){delete this.attributes[key];}
 append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
 prepend(node){node.parent=this;this.children.unshift(node);}
 before(node){node.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this),0,node);}
 remove(){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}
}
const find=(root,predicate)=>predicate(root)?root:root.children.map(n=>find(n,predicate)).find(Boolean);
function navFixture(h){
 const state={current:'all',month:'2027-01',hash:'a',dirty:false,filtered:false,hasSection:true,visible:true,scrolled:'',clicks:0};
 const child=new Events(),frame=h.frame(),stamp='2027-01-05T00:15:00Z';
 const section=k=>({querySelector:()=>({setAttribute(){},focus(){},scrollIntoView(){state.scrolled=k;}})});
 child.getElementById=id=>({value:id==='search'?(state.filtered?'user query':''):'all'});
 child.querySelector=s=>{
   if(s.startsWith('#category-tabs')){const k=s.includes('"waiting"')?'waiting':'negotiation';return {getAttribute:()=>String(state.current===k),click(){state.current=k;state.clicks++;}};}
   if(s.startsWith('#results'))return state.hasSection?section(s.includes('"waiting"')?'waiting':'negotiation'):null;
   return s.startsWith('.is-dirty')&&state.dirty?{}:null;
 };
 const rows=[{}],p=()=>({available:state.visible,month:state.month,proof:{source:{mode:'live',connectorVerified:true,capturedAt:stamp},projectionChecksum:state.hash},groups:{confirmed:{vessel:{rows}},negotiation:{rows}}});
 frame.contentWindow={location:{origin:h.win.location.origin},document:child,AAFSalesDashboard:{getMonth:()=>state.month,isAAFVerified:()=>true,getStockCardProjection:p}};
 const click=kind=>{const card={dataset:{stockCard:kind,orderHeaderMonth:'2027-01',sourceCapturedAt:stamp,projectionChecksum:'a'}},button={dataset:{stockCardNavigate:kind},closest:()=>card};h.stock.contains=n=>n===button;let result;h.doc.fire('aaf-stock-sales-view-request',{target:button,detail:{receive:v=>{result=v;}}});return result;};
 return {state,click,frame};
}
test('verified current card selects the native vessel or negotiation tab and scrolls to its actual section without refreshing',async()=>{
 const h=harness();h.win.location.origin='https://synthetic.example';h.app.start();await h.answer();const n=navFixture(h),frame=n.frame;
 assert.equal(n.click('sold').ok,true);assert.equal(n.state.scrolled,'waiting');
 assert.equal(n.click('reserved').ok,true);assert.equal(n.state.scrolled,'negotiation');
 assert.equal(n.click('reserved').ok,true);assert.equal(n.state.clicks,2);assert.equal(h.frame(),frame);assert.equal(h.requests.length,1);assert.equal(h.stock.draft,'untouched-owner-draft');h.app.destroy();
});
test('do not switch a historical selection, dirty draft, stale projection, filtered-away group, hidden/data-less or unauthorized frame',async()=>{
 const h=harness();h.win.location.origin='https://synthetic.example';h.app.start();await h.answer();const n=navFixture(h);
 for(const changes of [{month:'2026-12'},{dirty:true},{hash:'changed'},{filtered:true,hasSection:false},{visible:false}]){
   Object.assign(n.state,changes);assert.equal(n.click('sold').ok,false);assert.equal(n.state.clicks,0);assert.equal(n.state.scrolled,'');Object.assign(n.state,{month:'2027-01',dirty:false,hash:'a',filtered:false,hasSection:true,visible:true});
 }
 h.setShared(true);assert.equal(n.click('sold').ok,false);assert.equal(n.state.clicks,0);assert.equal(h.requests.length,1);h.app.destroy();
});
function harness({user={username:'admin',role:'admin'},shared=false,search='',accessMissing=false}={}){
 const win=new Events(),doc=new Events();doc.head=new Element('head');doc.body=new Element('body');doc.hidden=false;doc.createElement=tag=>new Element(tag);doc.getElementById=id=>find(doc.body,n=>n.id===id)||find(doc.head,n=>n.id===id);
 const downloads=new Element('div');downloads.id='stock-report-downloads';const stock=new Element('section');stock.id='stock-summary';stock.draft='untouched-owner-draft';doc.body.append(downloads,stock);
 let profile=user,token='synthetic-owner-session',capability=shared;
 const requests=[],intervals=new Map(),timeouts=new Map();let timer=0;
 Object.assign(win,{document:doc,location:{search},AbortController,sessionStorage:{getItem:key=>key==='aaf_user'?JSON.stringify(profile):null,setItem(){throw Error('Storage writes forbidden');},removeItem(){throw Error('Storage writes forbidden');}},setInterval(fn){const id=++timer;intervals.set(id,fn);return id;},clearInterval:id=>intervals.delete(id),setTimeout(fn){const id=++timer;timeouts.set(id,fn);return id;},clearTimeout:id=>timeouts.delete(id),fetch(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}});
 if(!accessMissing)win.AAFStockAccess={isShared:()=>capability,token:()=>token};
 const app=createStockSalesMeeting(win),flush=()=>new Promise(resolve=>setImmediate(resolve));
 const answer=async(status=200,value={ok:true,user:{username:'admin',role:'admin'}},index=requests.length-1)=>{requests[index].resolve({ok:status>=200&&status<300,status,json:async()=>value});await flush();};
 return {win,doc,app,requests,intervals,downloads,stock,answer,flush,setUser:v=>profile=v,setToken:v=>token=v,setShared:v=>capability=v,host:()=>doc.getElementById('stock-sales-meeting'),frame:()=>find(doc.body,n=>n.tagName==='IFRAME')};
}

test('only exact named owner with fresh server proof mounts once, before downloads, without changing stock DOM',async()=>{
 const h=harness();h.app.start();assert.equal(h.requests.length,1);assert.equal(h.frame(),undefined);
 assert.equal(h.requests[0].url,'https://aaf-grade-insight-2569.bbeautybbsoraai.chatgpt.site/api/aaf/portal/session');assert.equal(h.requests[0].options.method,'GET');
 await h.answer();const frame=h.frame();assert.equal(frame.src,'sales_month_summary.html');assert.equal(frame.referrerPolicy,'no-referrer');assert.equal(h.doc.body.children[0],h.host());assert.equal(h.host().open,true);
 frame.localDraft='retained';h.app.refresh();await h.answer();assert.equal(h.frame(),frame);assert.equal(frame.localDraft,'retained');assert.equal(h.stock.draft,'untouched-owner-draft');assert.equal(h.doc.getElementById('stock-summary'),h.stock);
 h.host().open=false;h.app.refresh();await h.answer();assert.equal(h.host().open,false);assert.equal(h.frame(),frame);assert.equal(h.stock.draft,'untouched-owner-draft');h.app.destroy();
});

test('purchaser, staff, alternate admin, shared Sales04, explicit sales view and missing access adapter remain untouched',async()=>{
 for(const options of [{user:null},{user:{username:'purchase_wood',role:'purchase_material'}},{user:{username:'sales04',role:'sales'}},{user:{username:'another',role:'admin'}},{shared:true},{search:'?view=sales'},{accessMissing:true}]){
  const h=harness(options);h.app.start();await h.flush();assert.equal(h.requests.length,0);assert.equal(h.host(),undefined);assert.equal(h.frame(),undefined);assert.equal(h.stock.draft,'untouched-owner-draft');h.app.destroy();
 }
});

test('cached forged owner cannot pass server denial or mismatched fresh role',async()=>{
 for(const [status,value] of [[403,{ok:false}],[200,{ok:true,user:{username:'admin',role:'sales'}}],[200,{ok:true,user:{username:'another',role:'admin'}}],[200,{ok:false,user:{username:'admin',role:'admin'}}]]){
  const h=harness();h.app.start();await h.answer(status,value);assert.equal(h.frame(),undefined);assert.equal(h.stock.draft,'untouched-owner-draft');h.app.destroy();
 }
});

test('transient failures and 401 conceal but never remove or remount a frame or its draft',async()=>{
 const h=harness();h.app.start();await h.answer();const frame=h.frame();frame.localDraft='unsaved-note';
 h.app.refresh();h.requests.at(-1).reject(Error('network'));await h.flush();assert.equal(frame.hidden,true);assert.equal(h.frame(),frame);
 h.app.refresh();await h.answer(401,{ok:false});assert.equal(frame.hidden,true);assert.equal(frame.localDraft,'unsaved-note');
 h.app.refresh();await h.answer();assert.equal(frame.hidden,false);assert.equal(h.frame(),frame);assert.equal(frame.localDraft,'unsaved-note');h.app.destroy();
});

test('identity change conceals old frame until explicit reconnect verifies owner without destroying its draft',async()=>{
 const h=harness();h.app.start();await h.answer();const frame=h.frame();frame.localDraft='old-owner-draft';const count=h.requests.length;
 h.setToken('synthetic-replacement-session');await h.app.refresh();assert.equal(frame.hidden,true);assert.equal(h.requests.length,count);assert.equal(frame.localDraft,'old-owner-draft');
 h.setToken('synthetic-owner-session');await h.app.refresh();assert.equal(frame.hidden,true);assert.equal(h.requests.length,count);assert.equal(h.frame(),frame);
 const retry=find(h.host(),n=>n.tagName==='BUTTON'&&n.textContent==='ตรวจสิทธิ์อีกครั้ง');assert.equal(retry.hidden,false);retry.fire('click');assert.equal(h.requests.length,count+1);assert.equal(frame.hidden,true);await h.answer();assert.equal(h.frame(),frame);assert.equal(frame.hidden,false);assert.equal(frame.localDraft,'old-owner-draft');h.app.destroy();
});

test('role/capability changes and stale asynchronous responses never expose an old owner frame',async()=>{
 const h=harness();h.app.start();h.setShared(true);await h.answer();assert.equal(h.frame(),undefined);assert.equal(h.host().hidden,true);h.app.destroy();
 const a=harness();a.app.start();await a.answer();const frame=a.frame();frame.localDraft='draft';a.app.refresh();a.setUser({username:'purchase_wood',role:'purchase_material'});await a.answer();assert.equal(frame.hidden,true);assert.equal(a.host().hidden,true);assert.equal(frame.localDraft,'draft');a.app.destroy();
});

test('pagehide aborts in-flight GET and pauses polling; pageshow verifies before restoring the same frame',async()=>{
 const h=harness();h.app.start();await h.answer();const frame=h.frame();frame.localDraft='draft';h.app.refresh();const request=h.requests.at(-1);h.win.fire('pagehide');assert.equal(request.options.signal.aborted,true);assert.equal(h.intervals.size,0);assert.equal(frame.hidden,true);
 await h.answer();assert.equal(frame.hidden,true);h.win.fire('pageshow',{persisted:true});assert.equal(h.intervals.size,1);await h.answer();assert.equal(frame.hidden,false);assert.equal(h.frame(),frame);assert.equal(frame.localDraft,'draft');h.app.destroy();
});

test('offline conceals data and visibility polling never loads hidden tabs or duplicates an active request',async()=>{
 const h=harness();h.app.start();await h.answer();const frame=h.frame();h.win.fire('offline');assert.equal(frame.hidden,true);h.win.fire('online');h.app.refresh();assert.equal(h.requests.length,2);await h.answer();assert.equal(frame.hidden,false);
 h.doc.hidden=true;for(const poll of h.intervals.values())poll();assert.equal(h.requests.length,2);h.doc.hidden=false;h.doc.fire('visibilitychange');await h.answer();assert.equal(h.requests.length,3);assert.equal(h.frame(),frame);h.app.destroy();
});

test('exact meeting heading and fullscreen retain the frame without any separate-page button',async()=>{
 const h=harness();h.app.start();await h.answer();const frame=h.frame(),button=find(h.host(),n=>n.tagName==='BUTTON'&&n.textContent==='ขยายเต็มจอ');
 assert.equal(find(h.host(),n=>n.tagName==='A'),undefined);assert.equal(find(h.host(),n=>n.tagName==='SUMMARY').textContent,'ประชุมติดตามยอดการขาย');assert.equal(h.host().attributes['aria-label'],'ประชุมติดตามยอดการขาย');assert.equal(frame.title,'ประชุมติดตามยอดการขาย');
 button.fire('click');await h.flush();assert.match(h.host().className,/stock-meeting-expanded/);assert.equal(h.frame(),frame);h.app.destroy();
});

test('destroy invalidates late GET and leaves stock data, DOM and storage alone',async()=>{
 const h=harness();h.app.start();h.app.destroy();await h.answer();assert.equal(h.frame(),undefined);assert.equal(h.host(),undefined);assert.equal(h.intervals.size,0);assert.equal(h.stock.draft,'untouched-owner-draft');assert.equal(h.doc.body.children.length,2);
});

test('bridge reads only its own same-origin explicit getter after owner proof and data-free notifications',async()=>{
 const h=harness(),values=[],child=new Events();h.win.location.origin='https://synthetic.example';h.win.AAFStockSummary={setLiveSalesCards:v=>values.push(structuredClone(v))};let reads=0,value={schemaVersion:'aaf-sales-current-stock-cards-v1',available:true,month:'synthetic'};
 h.app.start();assert.equal(values.length,0);await h.answer();const frame=h.frame();frame.localDraft='keep';frame.contentWindow={location:{origin:h.win.location.origin},document:child,AAFSalesDashboard:{getStockCardProjection(){reads++;return value;}}};frame.fire('load');
 assert.equal(reads,1);assert.deepEqual(values.at(-1),value);value={available:false,reason:'historical month selected'};child.fire('aaf-sales-stock-cards-changed',{detail:{token:'not read'}});assert.equal(reads,2);assert.equal(values.at(-1).reason,'historical month selected');assert.doesNotMatch(JSON.stringify(values),/not read/);assert.equal(h.stock.draft,'untouched-owner-draft');assert.equal(frame.localDraft,'keep');h.app.destroy();
});
test('bridge cannot keep sales visible after identity/offline/hidden/source-origin changes',async()=>{
 const h=harness(),values=[],child=new Events();h.win.location.origin='https://synthetic.example';h.win.AAFStockSummary={setLiveSalesCards:v=>values.push(v)};h.app.start();await h.answer();const frame=h.frame();let reads=0;frame.contentWindow={location:{origin:h.win.location.origin},document:child,AAFSalesDashboard:{getStockCardProjection(){reads++;return{available:true};}}};frame.fire('load');assert.equal(values.at(-1).available,true);
 h.doc.hidden=true;h.doc.fire('visibilitychange');assert.equal(values.at(-1).available,false);child.fire('aaf-sales-stock-cards-changed');assert.equal(reads,1);h.doc.hidden=false;h.win.fire('offline');child.fire('aaf-sales-stock-cards-changed');assert.equal(values.at(-1).available,false);assert.equal(reads,1);
 h.win.fire('online');await h.answer();assert.equal(values.at(-1).available,true);frame.contentWindow.location.origin='https://other.example';child.fire('aaf-sales-stock-cards-changed');assert.equal(values.at(-1).available,false);assert.equal(reads,2);h.app.destroy();
});
test('own-frame document reload detaches prior listener and shared Sales04 never activates a live card bridge',async()=>{
 const h=harness(),values=[],one=new Events(),two=new Events();h.win.location.origin='https://synthetic.example';h.win.AAFStockSummary={setLiveSalesCards:v=>values.push(v)};h.app.start();await h.answer();const frame=h.frame();let reads=0;frame.contentWindow={location:{origin:h.win.location.origin},document:one,AAFSalesDashboard:{getStockCardProjection(){reads++;return{available:true};}}};frame.fire('load');frame.contentWindow.document=two;frame.fire('load');one.fire('aaf-sales-stock-cards-changed');assert.equal(reads,2);two.fire('aaf-sales-stock-cards-changed');assert.equal(reads,3);h.app.destroy();two.fire('aaf-sales-stock-cards-changed');assert.equal(reads,3);
 const sales=harness({shared:true});sales.win.AAFStockSummary={setLiveSalesCards(){throw Error('must not activate owner bridge');}};sales.app.start();await sales.flush();assert.equal(sales.requests.length,0);sales.app.destroy();
});
test('warehouse drilldown requires visible own frame, verified identity and identical report/revision; no writes, reloads or navigation on mismatch',async()=>{
 const h=harness(),snap={revision:'94',reportDate:'2031-01-08',sheet:10,strip:20,equivalent25:15,planReportDate:'2031-01-03'};
 h.win.location.origin='https://synthetic.example';h.win.AAFStockSummary={getSavedFreeSummary:()=>snap};
 let focuses=0,scrolls=0;h.stock.querySelector=()=>({focus(){focuses++;},scrollIntoView(){scrolls++;}});
 h.app.start();await h.answer();const frame=h.frame();frame.contentWindow={location:{origin:h.win.location.origin},document:new Events()};const request=(revision,reportDate,version='v1')=>{let result;const detail={version,revision,reportDate,receive:s=>{result=s;}};frame.fire('aaf-stock-free-summary-request',{detail});frame.fire('aaf-stock-free-table-request',{detail});return result;};
 assert.equal(request(94,snap.reportDate),snap);assert.equal(scrolls,1);assert.equal(focuses,1);
 for(const [rev,date] of [[93,snap.reportDate],[undefined,snap.reportDate],[94,'2031-01-01']])assert.equal(request(rev,date),null);
 assert.equal(request(94,snap.reportDate,'v2'),undefined);
 h.doc.hidden=true;assert.equal(request(94,snap.reportDate),undefined);h.doc.hidden=false;
 frame.contentWindow.location.origin='https://other.example';assert.equal(request(94,snap.reportDate),undefined);
 frame.contentWindow.location.origin=h.win.location.origin;h.setToken('different');assert.equal(request(94,snap.reportDate),undefined);
 assert.equal(scrolls,1);assert.equal(h.stock.draft,'untouched-owner-draft');h.app.destroy();
});


