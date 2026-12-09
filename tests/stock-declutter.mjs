import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{createStockDeclutter}=require('../stock_declutter.js');

// Synthetic DOM only: no browser, company records, network or price service.
class Element{
  constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.parentNode=null;this.attributes={};this.className='';this.hidden=false;this.open=false;this.disabled=false;this.value='';this.events=new Map();this.textContent='';}
  get parentElement(){return this.parentNode;}get firstElementChild(){return this.children[0]||null;}
  get isConnected(){return this===this.ownerDocument.documentElement||!!this.parentNode?.isConnected;}
  get classList(){return{contains:name=>this.className.split(/\s+/).includes(name)};}
  append(...nodes){for(const node of nodes){node.remove();this.children.push(node);node.parentNode=this;}}
  remove(){if(!this.parentNode)return;if(this.contains(this.ownerDocument.activeElement))this.ownerDocument.activeElement=this.ownerDocument.body;const siblings=this.parentNode.children;siblings.splice(siblings.indexOf(this),1);this.parentNode=null;}
  replaceWith(node){const parent=this.parentNode;if(!parent)return;const index=parent.children.indexOf(this);this.remove();node.remove();parent.children.splice(index,0,node);node.parentNode=parent;}
  replaceChildren(...nodes){for(const child of [...this.children])child.remove();this.append(...nodes);}
  contains(node){return node===this||this.children.some(child=>child.contains(node));}
  setAttribute(key,value){this.attributes[key]=String(value);if(key==='id')this.id=String(value);}
  getAttribute(key){return this.attributes[key]??null;}hasAttribute(key){return Object.hasOwn(this.attributes,key);}removeAttribute(key){delete this.attributes[key];}
  matches(selector){if(selector.startsWith('#'))return this.id===selector.slice(1);if(selector.startsWith('.'))return this.classList.contains(selector.slice(1));const attr=selector.match(/^\[([\w-]+)\]$/);return attr?this.hasAttribute(attr[1]):this.tagName===selector.toUpperCase();}
  querySelectorAll(selector){const found=[];const visit=node=>{for(const child of node.children){if(child.matches(selector))found.push(child);visit(child);}};visit(this);return found;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  addEventListener(type,fn){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(fn);}
  removeEventListener(type,fn){this.events.set(type,(this.events.get(type)||[]).filter(value=>value!==fn));}
  click(){let current=this;const event={type:'click',target:this};while(current){for(const fn of current.events.get('click')||[])fn(event);current=current.parentNode;}}
  focus(options){this.ownerDocument.activeElement=this;this.lastFocusOptions=options;}
  setSelectionRange(start,end,direction){this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction;}
}
function harness({owner=true,menu=true,menuOpen=false,autoStart=true}={}){
  const doc={events:new Map()};doc.createElement=tag=>new Element(tag,doc);doc.documentElement=doc.createElement('html');doc.body=doc.createElement('body');doc.documentElement.append(doc.body);doc.activeElement=doc.body;
  doc.getElementById=id=>doc.documentElement.querySelector('#'+id);doc.addEventListener=(...args)=>Element.prototype.addEventListener.call(doc,...args);doc.removeEventListener=(...args)=>Element.prototype.removeEventListener.call(doc,...args);
  const make=(tag,cls,id)=>{const node=doc.createElement(tag);node.className=cls||'';node.id=id||'';return node;};
  const root=make('section','','stock-summary'),ownerTools=make('section','','stock-owner-tools'),ownerMenu=make('details','','stock-owner-plan-tools');ownerTools.hidden=!owner;ownerMenu.open=menuOpen;if(menu)ownerTools.append(ownerMenu);doc.body.append(root);
  const newView=()=>{
    const hero=make('header','ss-hero'),content=make('div','ss-content');hero.append(ownerTools);
    const overview=make('section','ss-daily-overview'),overviewFooter=make('p','ss-overview-footer');overview.append(overviewFooter);
    const title=make('div','ss-section-title'),number=make('span'),text=make('h3');number.textContent='01';text.textContent='Synthetic section title';title.append(number,text);
    const help=make('p','ss-reservation-help'),table=make('table','ss-stock-table'),sales=make('section','ss-sales-block'),title02=make('div','ss-section-title'),number02=make('span'),month=make('select');number02.textContent='02';title02.append(number02);month.value='2030-01';sales.append(title02,month);
    const footer=make('footer','ss-footer'),host=make('div');host.setAttribute('data-stock-price-panel-host','');host.setAttribute('data-html2canvas-ignore','');content.append(overview,host,title,help,table,sales,footer);root.replaceChildren(hero,content);
    return{hero,content,overview,overviewFooter,title,help,table,sales,title02,month,footer,host};
  };
  const view=newView(),panel=make('details','ss-price-panel'),input=make('input'),save=make('button');panel.open=true;input.value='12.345';input.disabled=true;save.disabled=true;panel.append(input,save);view.host.append(panel);
  const tasks=[],observers=[];class Observer{constructor(callback){this.callback=callback;observers.push(this);}observe(target,options){this.target=target;this.options=options;}disconnect(){this.disconnected=true;}}
  const win={document:doc,MutationObserver:Observer,queueMicrotask:callback=>tasks.push(callback),fetch(){throw Error('No network');},localStorage:{getItem(){throw Error('No storage');}}};
  const app=createStockDeclutter(win);if(autoStart)app.start();
  return{doc,win,app,root,ownerTools,ownerMenu,make,newView,panel,input,save,tasks,observers,...view,flush(){while(tasks.length)tasks.shift()();},mutation(){for(const observer of observers)if(!observer.disconnected)observer.callback([]);},focusout(){for(const fn of doc.events.get('focusout')||[])fn({target:input});}};
}
const marked=node=>node.getAttribute('data-stock-declutter-hide');

test('compact saved-basis and manual-Free warnings stay visible outside legacy prose',()=>{
  const h=harness(),basis=h.make('section','ss-data-basis'),warning=h.make('p','ss-data-basis-warning');
  basis.setAttribute('data-saved-reservations-basis','');basis.append(warning);h.content.append(basis);h.app.restore(h.root);
  assert.equal(marked(basis),null);assert.equal(marked(warning),null);assert.equal(basis.hidden,false);
  assert.equal(warning.isConnected,true);assert.equal(marked(h.help),'reservation-help');
});

test('owner declutters requested captions and old sales/footer without removing tables, source nodes or selector state',()=>{
  const h=harness();assert.equal(marked(h.overviewFooter),'overview-footer');assert.equal(marked(h.title),'section01-title');assert.equal(marked(h.help),'reservation-help');
  assert.equal(marked(h.sales),'owner-legacy-sales');assert.equal(marked(h.footer),'owner-report-footer');assert.equal(marked(h.title02),null);
  assert.equal(h.table.isConnected,true);assert.equal(marked(h.table),null);assert.equal(h.month.value,'2030-01');assert.equal(h.sales.hidden,false);assert.equal(h.footer.hidden,false);
});

test('price editor is the identical retained node under existing owner tools, with drafts, controls and events intact',()=>{
  const h=harness();let clicks=0;h.save.addEventListener('click',()=>clicks++);
  assert.equal(h.host.parentNode,h.ownerMenu);assert.equal(h.app.getPriceHost(h.root),h.host);assert.equal(h.panel.open,true);assert.equal(h.ownerMenu.open,false);
  assert.equal(h.input.value,'12.345');assert.equal(h.input.disabled,true);assert.equal(h.save.disabled,true);h.save.click();assert.equal(clicks,1);
  for(let i=0;i<5;i++)h.app.restore(h.root);
  assert.equal(h.root.querySelectorAll('[data-stock-price-panel-host]').length,1);assert.equal(h.ownerMenu.querySelectorAll('[data-stock-declutter-controls]').length,1);assert.equal(h.save.events.get('click').length,1);
});

test('shared, denied or missing-owner-menu views keep their legacy monthly UI and native price location',()=>{
  for(const options of [{owner:false},{menu:false}]){
    const h=harness(options);assert.equal(marked(h.sales),null);assert.equal(marked(h.footer),null);assert.equal(h.host.parentNode,h.content);
    assert.equal(h.ownerTools.hidden,options.owner===false);assert.equal(h.input.disabled,true);assert.equal(h.save.disabled,true);assert.equal(h.ownerMenu.open,false);
    assert.equal(h.doc.documentElement.querySelector('[data-stock-declutter-controls]'),null);
    assert.equal(marked(h.overviewFooter),'overview-footer');assert.equal(marked(h.title),'section01-title');
  }
});

test('permission hiding restores legacy display without unhiding owner controls or moving private drafts out',()=>{
  const h=harness();h.ownerTools.hidden=true;h.mutation();h.flush();
  assert.equal(marked(h.sales),null);assert.equal(marked(h.footer),null);assert.equal(h.ownerTools.hidden,true);assert.equal(h.host.parentNode,h.ownerMenu);assert.equal(h.input.disabled,true);assert.equal(h.input.value,'12.345');
});

test('native retain/replace/restore hooks preserve the exact editor across repeated report replacement',()=>{
  const h=harness({menuOpen:true});let changes=0;h.input.addEventListener('input',()=>changes++);h.input.value='draft 44.5';
  for(let i=0;i<4;i++){
    const retained=h.app.getPriceHost(h.root);retained.remove();h.doc.body.append(h.ownerTools);
    const view=h.newView();view.host.replaceWith(retained);h.app.restore(h.root);
    assert.equal(h.app.getPriceHost(h.root),h.host);assert.equal(h.host.parentNode,h.ownerMenu);assert.equal(h.input.value,'draft 44.5');assert.equal(h.panel.open,true);assert.equal(h.ownerMenu.open,true);
    assert.equal(h.root.querySelectorAll('[data-stock-price-panel-host]').length,1);assert.equal(marked(view.sales),'owner-legacy-sales');assert.equal(marked(view.table),null);
  }
  for(const fn of h.input.events.get('input'))fn({target:h.input});assert.equal(changes,1);
});

test('editor remains recoverable while owner toolbar is parked outside an errored report',()=>{
  const h=harness();h.input.value='draft during report error';const parking=h.make('div');parking.hidden=true;h.doc.body.append(parking);parking.append(h.ownerTools);h.root.replaceChildren();
  assert.equal(h.app.getPriceHost(h.root),h.host);assert.equal(h.input.value,'draft during report error');
  const retained=h.app.getPriceHost(h.root);retained.remove();const view=h.newView();view.host.replaceWith(retained);h.app.restore(h.root);
  assert.equal(h.host.parentNode,h.ownerMenu);assert.equal(h.input.value,'draft during report error');assert.equal(h.root.querySelectorAll('[data-stock-price-panel-host]').length,1);
});

test('typing into the visible editor is not hidden inside a closed menu until normal focus-out',()=>{
  const h=harness({autoStart:false});h.input.focus();h.input.setSelectionRange(1,4,'backward');h.app.start();assert.equal(h.host.parentNode,h.content);assert.equal(h.doc.activeElement,h.input);assert.equal(h.ownerMenu.open,false);
  const other=h.make('input');h.doc.body.append(other);other.focus();h.focusout();h.flush();
  assert.equal(h.host.parentNode,h.ownerMenu);assert.equal(h.doc.activeElement,other);assert.equal(h.input.value,'12.345');assert.equal(h.input.selectionStart,1);assert.equal(h.input.selectionEnd,4);
});

test('moving into an already open menu preserves text focus and selection without scrolling',()=>{
  const h=harness({menuOpen:true,autoStart:false});h.input.focus();h.input.setSelectionRange(2,5,'backward');h.app.start();
  assert.equal(h.host.parentNode,h.ownerMenu);assert.equal(h.doc.activeElement,h.input);assert.deepEqual(h.input.lastFocusOptions,{preventScroll:true});assert.deepEqual([h.input.selectionStart,h.input.selectionEnd,h.input.selectionDirection],[2,5,'backward']);assert.equal(h.ownerMenu.open,true);
});

test('owner can reversibly reveal original monthly section and footer without remount or source calls',()=>{
  const h=harness(),button=h.ownerMenu.querySelector('[data-stock-declutter-reveal]');button.click();
  assert.equal(marked(h.sales),null);assert.equal(marked(h.footer),null);assert.equal(button.getAttribute('aria-pressed'),'true');assert.equal(h.month.value,'2030-01');
  h.app.restore(h.root);assert.equal(marked(h.sales),null);button.click();assert.equal(marked(h.sales),'owner-legacy-sales');assert.equal(marked(h.footer),'owner-report-footer');assert.equal(button.getAttribute('aria-pressed'),'false');
});

test('observer batches passive rerender work and stop does not destroy any retained node or draft',()=>{
  const h=harness();h.mutation();h.mutation();assert.equal(h.tasks.length,1);h.flush();assert.equal(h.tasks.length,0);
  h.mutation();h.app.stop();h.flush();assert.equal(h.observers[0].disconnected,true);assert.equal(h.input.value,'12.345');assert.equal(h.host.isConnected,true);
});

test('module is presentation-only: no remote, storage, editor mounting, cloned controls or permission/value changes',()=>{
  const source=readFileSync(new URL('../stock_declutter.js',import.meta.url),'utf8');
  assert.doesNotMatch(source,/\bfetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|postMessage|\.innerHTML\s*=|cloneNode|\.value\s*=|\.disabled\s*=|\.hidden\s*=|\.open\s*=|location\./);
  assert.doesNotMatch(source,/AAFStockPrice(?:Editor|Panel)|\.mount\s*\(|\.save\s*\(|pricesAndNotes\s*=/);
  assert.match(source,/data-html2canvas-ignore/);assert.match(source,/getPriceHost/);
});
