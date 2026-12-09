import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const panel=require('../stock_price_panel.js'),{renderCells}=require('../stock_mail_price_rows.js');
const key='2.5|AAA|1220|2440|sheet',small='2.5|AAA|1200|2400|sheet',when='2030-01-06';
const base={key,rawKeys:['outer','reverse'],w:1220,l:2440,t:2.5,grade:'AAA',unit:'sheet',qty:999,freeQty:444,price:10,currency:'USD',priceStatus:'saved-price'};
const entry=(raw,qty,changes={})=>({id:'line:'+raw,key:raw,priceKey:key,w:1220,l:2440,t:2.5,grade:'AAA',unit:'sheet',qty,canPrice:true,...changes});
const src={reportDate:when,revision:9,status:'ready',issues:[],rows:[entry('outer',111),entry('reverse',22,{w:2440,l:1220})]};
const extra={...base,key:small,rawKeys:['smaller'],w:1200,l:2400,qty:0,freeQty:0};
const ctx={reportDate:when,revision:'9',mailPriceSource:src,savedCatalog:{catalogRevision:3},rows:[{...base,key:'outer',catalogPrice:10,catalogCurrency:'USD'}]};
test('source lines preserve mail amounts and orientations; one shared exact price editor, never one per repeated source line',()=>{
  const draft=new Map([[key,{value:'12.75',currency:'THB'}]]),before=structuredClone(src);
  const html=panel.mailMarkup(src,[base,extra],'all',draft,true,renderCells,ctx,false);
  const mail=html.split('data-spp-extra')[0];
  assert.match(mail,/111 แผ่น/);assert.match(mail,/22 แผ่น/);assert.ok(mail.indexOf('111 แผ่น')<mail.indexOf('22 แผ่น'));
  assert.doesNotMatch(mail,/999|444/);assert.equal((mail.match(/data-spp-price /g)||[]).length,1);assert.match(mail,/12.75/);assert.match(mail,/ใช้ราคาเดียวกับลำดับ 1/);
  assert.match(html,/data-spp-extra/);assert.match(html,/2.5\|AAA\|1200\|2400\|sheet/);assert.deepEqual(src,before);
});
test('unknown stock revision, missing original qty and unbound original row cannot accidentally get writable prices',()=>{
  const wrong=panel.mailMarkup(src,[base],'all',new Map(),true,renderCells,{...ctx,revision:10},false);assert.doesNotMatch(wrong,/data-mail-price-row/);
  const ambiguous={...src,status:'partial',issues:['<test>'],rows:[entry('wrong',null)]};
  const html=panel.mailMarkup(ambiguous,[base],'all',new Map(),true,renderCells,ctx,false).split('data-spp-extra')[0];
  assert.match(html,/&lt;test&gt;/);assert.match(html,/รอตรวจสเปก/);assert.doesNotMatch(html,/data-spp-price|999/);
});
test('when price permission is denied markup is read-only and does not show maintenance controls',()=>{
  const html=panel.mailMarkup(src,[base,extra],'all',new Map(),false,renderCells,ctx,true);assert.match(html,/อ่านอย่างเดียว/);assert.doesNotMatch(html,/data-spp-price|data-spp-currency|data-spp-extra/);
});
test('Sales04: mail visible before catalog proof; only fresh price grant enables review, draft survives repaint, submit contains only price/currency',async()=>{
  const events=new Map(),writes=[],noop=()=>{},nodes=new Map(),doc={defaultView:{AAFStockAccess:{isShared:()=>true},AAFStockMailPriceRows:{renderCells},addEventListener:noop}};
  const el=()=>({innerHTML:'',textContent:'',classList:{toggle:noop},addEventListener:noop,querySelector:()=>null});
  for(const key of ['[data-stock-price-panel]','[data-spp-content]','[data-spp-status]','[data-spp-review]','[data-spp-coverage]'])nodes.set(key,el());
  nodes.get('[data-stock-price-panel]').querySelector=sel=>sel==='summary'?{firstChild:{}}:el();
  const host={id:'stock-mail-prices',ownerDocument:doc,contains:()=>true,querySelector:s=>nodes.get(s),querySelectorAll:()=>[],addEventListener:(t,f)=>events.set(t,f)};
  let state={loaded:false,rows:[],canEdit:false};
  const service={getState:()=>structuredClone(state),load:async()=>{state={loaded:true,canEdit:true,reportDate:when,revision:9,rows:[base]};},save:async changes=>writes.push(structuredClone(changes))};
  const controller=panel.mount(host,{context:ctx,service}),content=nodes.get('[data-spp-content]');
  assert.match(content.innerHTML,/111 แผ่น/);assert.match(content.innerHTML,/data-spp-price[^>]*disabled/);assert.equal(state.loaded,false);
  await controller.load();const tr={dataset:{pricePanelKey:key},querySelector:()=>({value:'USD'})};
  events.get('input')({target:{value:'17.75',matches:s=>s==='[data-spp-price]',closest:()=>tr,setAttribute:noop}});
  assert.equal(controller.hasDraft(),true);assert.equal(panel.mount(host,{context:{...ctx,mailPriceSource:{...src,status:'partial'}},service}),controller);
  assert.match(content.innerHTML,/value="17.75"/);assert.equal(writes.length,0);
  const click=selector=>events.get('click')({target:{closest:()=>({disabled:false,matches:s=>s===selector})}});
  await click('[data-spp-stage]');assert.equal(writes.length,0);await click('[data-spp-confirm]');
  assert.deepEqual(writes,[[{key,price:17.75,currency:'USD'}]]);assert.equal(controller.hasDraft(),false);
});
