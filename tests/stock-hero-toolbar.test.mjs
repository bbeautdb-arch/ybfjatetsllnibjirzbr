import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createStockHeroToolbar}=require('../stock_hero_toolbar.js');

// A deliberately small synthetic DOM: no browser, network or company data.
class Element {
  constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.parentNode=null;this.attributes={};this.className='';this.hidden=false;this.disabled=false;this.value='';this.events=new Map();}
  get isConnected(){return this===this.ownerDocument.documentElement||!!this.parentNode?.isConnected;}
  get parentElement(){return this.parentNode;}
  append(...nodes){for(const node of nodes){node.remove();this.children.push(node);node.parentNode=this;}}
  before(node){const parent=this.parentNode;if(!parent)return;node.remove();const index=parent.children.indexOf(this);parent.children.splice(index,0,node);node.parentNode=parent;}
  remove(){if(!this.parentNode)return;if(this.contains(this.ownerDocument.activeElement))this.ownerDocument.activeElement=this.ownerDocument.body;const list=this.parentNode.children;list.splice(list.indexOf(this),1);this.parentNode=null;}
  replaceChildren(...nodes){for(const child of [...this.children])child.remove();this.append(...nodes);}
  contains(node){return node===this||this.children.some(child=>child.contains(node));}
  setAttribute(key,value){this.attributes[key]=String(value);if(key==='id')this.id=value;}
  getAttribute(key){return this.attributes[key]??null;}
  matches(selector){
    if(selector==='[hidden]')return this.hidden;
    const attr=selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
    if(attr)return Object.hasOwn(this.attributes,attr[1])&&(attr[2]===undefined||this.attributes[attr[1]]===attr[2]);
    if(selector.startsWith('.'))return this.className.split(/\s+/).includes(selector.slice(1));
    if(selector.startsWith('#'))return this.id===selector.slice(1);
    return this.tagName===selector.toUpperCase();
  }
  closest(selector){return this.matches(selector)?this:this.parentNode?.closest(selector)||null;}
  querySelectorAll(selector){
    const parts=selector.split(' > '),results=[];
    const visit=node=>{for(const child of node.children){if(child.matches(parts.at(-1))&&(parts.length===1||child.parentNode.matches(parts[0])))results.push(child);visit(child);}};
    visit(this);return results;
  }
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  addEventListener(type,fn){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(fn);}
  click(){const event={type:'click',target:this};let node=this;while(node){for(const fn of node.events.get('click')||[])fn(event);node=node.parentNode;}}
  focus(options){this.ownerDocument.activeElement=this;this.lastFocusOptions=options;}
  setSelectionRange(start,end,direction){this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction;}
}
function harness({owner=true,sales=false,withHero=true}={}){
  const doc={};doc.createElement=tag=>new Element(tag,doc);doc.documentElement=doc.createElement('html');doc.head=doc.createElement('head');doc.body=doc.createElement('body');doc.documentElement.append(doc.head,doc.body);doc.activeElement=doc.body;
  doc.getElementById=id=>doc.documentElement.querySelector('#'+id);
  const make=(tag,id,cls)=>{const node=doc.createElement(tag);node.id=id||'';node.className=cls||'';return node;};
  const ownerTools=make('section','stock-owner-tools');ownerTools.hidden=!owner;
  const reload=make('button','stock-owner-reload'),importButton=make('button','btn-open-auto-mail-import');importButton.hidden=!owner;
  const ownerDetails=make('details','stock-owner-plan-tools');ownerDetails.hidden=!owner;ownerDetails.open=true;
  const ownerDraft=make('input','synthetic-owner-input');ownerDraft.value='synthetic unsaved setting';ownerDetails.append(ownerDraft);ownerTools.append(reload,importButton,ownerDetails);
  const salesTools=make('section','stock-sales-tools');salesTools.hidden=!sales;const salesReload=make('button','stock-sales-reload');salesTools.append(salesReload);
  const downloads=make('div','stock-report-downloads'),excel=make('button','stock-export-excel'),status=make('span','stock-excel-status'),retry=make('a','stock-download-ready');retry.hidden=true;downloads.append(status,excel,retry);
  const links=make('details','stock-sales-link-manager');links.hidden=!owner;links.open=false;const linkInput=make('input','synthetic-link-label'),secret=make('textarea','synthetic-link-result');linkInput.value='Synthetic team label';secret.value='synthetic confidential result';links.append(linkInput,secret);
  const access=make('aside','stock-report-access');access.hidden=true;
  const root=make('section','stock-summary');doc.body.append(downloads,ownerTools,salesTools,links,access,root);
  const render=()=>{
    const sheet=make('article',null,'ss-sheet'),hero=make('header',null,'ss-hero'),title=make('div'),meta=make('div',null,'ss-hero-meta');hero.append(title,meta);
    const content=make('div',null,'ss-content'),context=make('div',null,'ss-context');context.textContent='ข้อมูลส่วนกลางล่าสุด synthetic';
    const overview=make('section',null,'ss-daily-overview'),actions=make('div',null,'ss-overview-actions'),collapse=make('button'),expand=make('button'),image=make('button',null,'ss-overview-download');collapse.setAttribute('data-stock-overview-action','collapse');expand.setAttribute('data-stock-overview-action','expand');actions.append(collapse,expand,image);overview.append(actions);
    content.append(context,overview);sheet.append(hero,content);root.replaceChildren(sheet);return{hero,context,actions,collapse,expand,image};
  };
  let view=withHero?render():{};
  const win={document:doc,fetch(){throw Error('Network forbidden');},localStorage:{getItem(){throw Error('Storage forbidden');}},sessionStorage:{getItem(){throw Error('Credentials forbidden');}}};
  const app=createStockHeroToolbar(win);app.start();
  return{doc,win,app,root,ownerTools,ownerDetails,ownerDraft,reload,importButton,salesTools,salesReload,downloads,excel,status,retry,links,linkInput,secret,access,make,render,...view};
}
function managed(h){return[h.ownerTools,h.salesTools,h.downloads,h.links];}

test('unifies original controls in one hero, keeps permissions and delegated overview actions',()=>{
  const h=harness(),toolbar=h.hero.querySelector('[data-stock-hero-toolbar]');
  assert.ok(toolbar);assert.equal(h.root.querySelectorAll('[data-stock-hero-toolbar]').length,1);
  for(const node of managed(h))assert.ok(toolbar.contains(node));
  assert.equal(h.salesTools.hidden,true);assert.equal(h.ownerTools.hidden,false);assert.equal(h.links.open,false);assert.equal(h.ownerDetails.open,true);
  assert.ok(toolbar.contains(h.context));assert.equal(h.root.querySelector('.ss-content > .ss-context'),null);
  let reload=0,excel=0,collapse=0;h.reload.addEventListener('click',()=>reload++);h.excel.addEventListener('click',()=>excel++);h.root.addEventListener('click',e=>{if(e.target.getAttribute('data-stock-overview-action')==='collapse')collapse++;});
  h.reload.click();h.excel.click();h.collapse.click();assert.deepEqual([reload,excel,collapse],[1,1,1]);
  h.app.restore(h.root);assert.equal(h.root.querySelectorAll('[data-stock-hero-toolbar]').length,1);assert.equal(h.doc.getElementById('stock-export-excel'),h.excel);
});

test('repeated report replacement preserves exact nodes, drafts, selections, focus and listeners',()=>{
  const h=harness();let clicks=0;h.excel.addEventListener('click',()=>clicks++);h.linkInput.value='unfinished label ';h.links.open=true;h.linkInput.focus();h.linkInput.setSelectionRange(2,6,'backward');h.excel.disabled=true;h.retry.hidden=false;h.retry.href='blob:synthetic-only';
  for(let i=0;i<4;i++){
    h.app.retain(h.root);
    for(const node of managed(h)){assert.ok(node.isConnected);assert.ok(!h.root.contains(node));assert.equal(h.doc.getElementById(node.id),node);}
    h.render();h.app.restore(h.root);
    for(const node of managed(h))assert.ok(h.root.contains(node));
    assert.equal(h.doc.activeElement,h.linkInput);assert.deepEqual(h.linkInput.lastFocusOptions,{preventScroll:true});assert.equal(h.linkInput.selectionStart,2);assert.equal(h.linkInput.selectionEnd,6);assert.equal(h.linkInput.selectionDirection,'backward');
    assert.equal(h.linkInput.value,'unfinished label ');assert.equal(h.secret.value,'synthetic confidential result');assert.equal(h.ownerDraft.value,'synthetic unsaved setting');assert.equal(h.links.open,true);assert.equal(h.ownerDetails.open,true);assert.equal(h.excel.disabled,true);assert.equal(h.retry.hidden,false);assert.equal(h.retry.href,'blob:synthetic-only');
  }
  h.excel.click();assert.equal(clicks,1);assert.equal(h.doc.documentElement.querySelectorAll('#stock-export-excel').length,1);
});

test('render does not steal intentionally changed focus or focus a newly hidden owner field',()=>{
  const h=harness(),other=h.make('input','external-draft');other.value='keep';h.doc.body.append(other);
  h.linkInput.focus();h.app.retain(h.root);h.render();other.focus();h.app.restore(h.root);assert.equal(h.doc.activeElement,other);assert.equal(other.value,'keep');
  h.linkInput.focus();h.app.retain(h.root);h.links.hidden=true;h.render();h.app.restore(h.root);assert.notEqual(h.doc.activeElement,h.linkInput);assert.equal(h.links.hidden,true);
});

test('error fallback preserves reload/export nodes and drafts, then recovery remounts once',()=>{
  const h=harness();h.linkInput.focus();h.linkInput.value='draft before error';h.app.fallback(h.root);h.root.replaceChildren();
  for(const node of managed(h)){assert.ok(node.isConnected);assert.ok(!h.root.contains(node));}
  assert.equal(h.doc.activeElement,h.linkInput);assert.equal(h.linkInput.value,'draft before error');assert.equal(h.salesTools.hidden,true);
  h.app.retain(h.root);const view=h.render();h.app.restore(h.root);for(const node of managed(h))assert.ok(view.hero.contains(node));assert.equal(h.linkInput.value,'draft before error');
});

test('Sales04/denied states never gain owner tools, and hiding report still conceals controls',()=>{
  const h=harness({owner:false,sales:true});h.app.retain(h.root);h.render();h.app.restore(h.root);
  assert.equal(h.ownerTools.hidden,true);assert.equal(h.links.hidden,true);assert.equal(h.importButton.hidden,true);assert.equal(h.ownerDetails.hidden,true);assert.equal(h.salesTools.hidden,false);
  h.root.hidden=true;assert.ok(h.salesReload.closest('[hidden]'));h.app.fallback(h.root);assert.equal(h.ownerTools.hidden,true);assert.equal(h.links.hidden,true);assert.equal(h.importButton.hidden,true);assert.equal(h.root.hidden,true);assert.ok(h.salesReload.closest('[hidden]'));
});

test('missing initial report leaves controls usable, late-created controls join original hero',()=>{
  const h=harness({withHero:false});assert.equal(h.doc.body.querySelector('[data-stock-hero-toolbar]'),null);assert.ok(h.excel.isConnected);
  h.app.retain(h.root);const view=h.render();h.app.restore(h.root);assert.ok(view.hero.contains(h.excel));
  h.links.remove();const replacement=h.make('details','stock-sales-link-manager');replacement.hidden=true;h.doc.body.append(replacement);h.app.restore(h.root);assert.ok(view.hero.contains(replacement));assert.equal(replacement.hidden,true);
});

test('module has no data access, navigation, privilege changes, cloned controls or credential serialization',()=>{
  const source=fs.readFileSync(new URL('../stock_hero_toolbar.js',import.meta.url),'utf8');
  assert.doesNotMatch(source,/\bfetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|postMessage|\.contentWindow|\.innerHTML\s*=|cloneNode|\.value\s*=|\.disabled\s*=|location\./);
  assert.doesNotMatch(source,/node\.hidden\s*=|links\.hidden\s*=|ownerTools\.hidden\s*=/);
  assert.match(source,/data-html2canvas-ignore/);assert.match(source,/\[hidden\]\{display:none!important\}/);
});

test('render hooks surround the destructive report update and error removal; only display metadata changes',()=>{
  const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
  const summary=read('stock_summary.js'),update=summary.slice(summary.indexOf('  function update(data,calculate){'));
  assert.ok(update.indexOf('AAFStockHeroToolbar?.retain(root)')<update.indexOf('root.innerHTML='));
  assert.ok(update.indexOf('AAFStockHeroToolbar?.restore(root)')>update.indexOf('root.innerHTML='));
  assert.ok(update.indexOf('AAFStockHeroToolbar?.restore(root)')<update.indexOf('restorePhysicalGrades(root)'));
  const error=summary.slice(summary.indexOf('  function showError(message){'),summary.indexOf('  let jumpedToCash'));
  assert.ok(error.indexOf('AAFStockHeroToolbar?.fallback(root)')<error.indexOf("root.querySelector('.ss-sheet')?.remove()"));
  const manager=read('stock_manager.html');assert.ok(manager.indexOf('stock_hero_toolbar.js?v=20261210-mail-prices-v1')<manager.indexOf('stock_summary.js?v=20261210-mail-prices-v1'));
  assert.match(manager,/purchasing-only-guard\.js/);assert.match(manager,/stock_access\.js/);assert.match(manager,/stock_shared\.js\?v=20261210-mail-prices-v1/);
  const shared=read('stock_shared.js');assert.match(shared,/\$\('stock-owner-tools'\).hidden=!\(isOwner\(\)&&can\('import'\)\)/);assert.match(shared,/\$\('stock-sales-tools'\).hidden=!salesLink/);
});

test('pure report/PNG builders contain no owner toolbar, controls, link secrets or actor credentials',()=>{
  const source=fs.readFileSync(new URL('../stock_summary.js',import.meta.url),'utf8');
  const context={window:{},document:{getElementById:()=>null,createElement:()=>({}),head:{append(){}}}};
  vm.runInNewContext(source,context);
  const stock={revision:1,report:{reportDate:'2026-12-01',sourceRowCount:1},updatedAt:'2026-12-01T00:00:00Z',exchangeRate:35,rows:[{key:'test',w:1220,l:2440,t:2.5,grade:'AAA',unit:'sheet',qty:8,baseQty:8,freeQty:8,committedQty:0,d90:8,d180:0,d270:0,d360:0,dOver:0,priceObj:{price:2,currency:'THB'}}],actor:{token:'synthetic-secret-not-for-report'},salesLinks:[{url:'synthetic-link-secret-not-for-report'}]};
  const before=JSON.stringify(stock),api=context.window.AAFStockSummary,m=api.buildModel(stock,r=>({eq:r.qty,value:r.qty*2,freeValue:r.freeQty*2,price:2,curr:'THB'}));
  const html=api.renderHTML(m),overview=api.renderDailyOverview(m);
  for(const output of[html,overview])assert.doesNotMatch(output,/stock-hero-toolbar|stock-owner-tools|stock-sales-link-manager|stock-report-downloads|synthetic-secret-not-for-report|synthetic-link-secret-not-for-report/);
  assert.equal(JSON.stringify(stock),before);assert.match(html,/รายงานสต๊อกและติดตามการขาย/);assert.equal((html.match(/data-stock-card="/g)||[]).length,4);
});

test('meeting mounts outside replaceable stock root even when owner verification starts after toolbar consolidation',async()=>{
  const {createStockSalesMeeting}=require('../stock_sales_meeting.js');
  for(const consolidated of[false,true]){
    const h=harness({withHero:consolidated}),listeners=new Map();let request;
    Object.assign(h.win,{location:{search:''},AbortController,sessionStorage:{getItem:()=>JSON.stringify({username:'admin',role:'admin'})},AAFStockAccess:{isShared:()=>false,token:()=> 'synthetic-session'},setInterval:()=>1,clearInterval(){},setTimeout:()=>2,clearTimeout(){},addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener(){},fetch:()=>new Promise(resolve=>request=resolve)});
    h.doc.addEventListener=()=>{};h.doc.removeEventListener=()=>{};h.doc.querySelector=selector=>h.doc.body.querySelector(selector);h.doc.body.removeAttribute=key=>delete h.doc.body.attributes[key];
    const app=createStockSalesMeeting(h.win);app.start();
    const host=h.doc.getElementById('stock-sales-meeting');assert.ok(host);assert.equal(host.parentNode,h.doc.body);assert.ok(!h.root.contains(host));
    const expected=consolidated?h.root:h.downloads;assert.ok(h.doc.body.children.indexOf(host)<h.doc.body.children.indexOf(expected));
    request({ok:true,json:async()=>({ok:true,user:{username:'admin',role:'admin'}})});await new Promise(resolve=>setImmediate(resolve));
    const frame=host.querySelector('iframe');assert.ok(frame);frame.value='synthetic retained meeting draft';
    h.app.retain(h.root);h.render();h.app.restore(h.root);assert.equal(host.parentNode,h.doc.body);assert.equal(host.querySelector('iframe'),frame);assert.equal(frame.value,'synthetic retained meeting draft');
  }
});

