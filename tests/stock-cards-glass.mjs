import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const css=read('stock_cards_glass.css').replace(/\/\*[\s\S]*?\*\//g,'');
function splitSelectors(text){
  const result=[];let start=0,depth=0,quote='';
  for(let i=0;i<text.length;i++){
    const char=text[i];if(quote){if(char===quote&&text[i-1]!=='\\')quote='';continue;}
    if(char==='"'||char==="'"){quote=char;continue;}
    if(char==='('||char==='[')depth++;else if(char===')'||char===']')depth--;
    else if(char===','&&depth===0){result.push(text.slice(start,i).trim());start=i+1;}
  }
  return [...result,text.slice(start).trim()].filter(Boolean);
}
function parseRules(text,contexts=[]){
  const result=[];let position=0;
  while(position<text.length){
    const start=text.indexOf('{',position);if(start<0){assert.equal(text.slice(position).trim(),'','unexpected trailing CSS');break;}
    const selector=text.slice(position,start).trim();let depth=1,quote='',end=start+1;
    for(;end<text.length&&depth;end++){
      const char=text[end];if(quote){if(char===quote&&text[end-1]!=='\\')quote='';continue;}
      if(char==='"'||char==="'"){quote=char;continue;}if(char==='{')depth++;else if(char==='}')depth--;
    }
    assert.equal(depth,0,'balanced CSS blocks');const body=text.slice(start+1,end-1).trim();
    if(selector.startsWith('@'))result.push(...parseRules(body,[...contexts,selector]));
    else result.push({selectors:splitSelectors(selector),body,contexts});position=end;
  }
  return result;
}
const rules=parseRules(css),matches=(selector,body=()=>true)=>rules.filter(rule=>rule.selectors.some(value=>selector.test(value))&&body(rule.body));
const base=rule=>!rule.contexts.some(context=>/max-width|prefers-|forced-colors|@supports/.test(context));

test('glass stylesheet remains inside the existing daily four-card area and cannot style other modules',()=>{
  assert.ok(rules.length>0);
  for(const rule of rules)for(const selector of rule.selectors){
    assert.ok(selector.includes('#stock-summary'),selector);assert.ok(selector.includes('.ss-daily-overview'),selector);
    assert.doesNotMatch(selector,/iframe|stock-sales-meeting|stock-order-review|\.ss-aging|\.ss-hero\b/);
  }
  assert.doesNotMatch(css,/@import|@font-face|url\s*\(|javascript:|expression\s*\(/i,'presentation requires no remote assets or executable CSS');
});

test('new presentation is screen-only so native print and detached image export remain on their original styles',()=>{
  for(const rule of rules)assert.ok(rule.contexts.some(context=>/^@media\s+screen\b/.test(context)),rule.selectors.join(','));
  const source=read('stock_summary.js');
  assert.match(source,/box\.dataset\.aafStockSummary=''/);
  assert.match(source,/box\.className='ss-export'/);
  assert.doesNotMatch(source,/box\.id\s*=\s*['"]stock-summary['"]/);
  assert.match(source,/setCardView\(card,which!=='overview'\)/);
  assert.match(source,/\[data-aaf-stock-summary\] \.ss-card-detail-content\[hidden\][^\n]*display:none!important/);
});

test('label/value spacing explicitly covers both live lines and legacy rows',()=>{
  for(const className of ['ss-overview-line','ss-overview-row']){
    const layout=matches(new RegExp('\\.'+className+'(?:[\\s,:)]|$)'),body=>/display\s*:\s*(?:grid|flex)\s*;/.test(body)&&/(?:gap|column-gap)\s*:\s*[^;]*[1-9]/.test(body)).filter(base);
    assert.ok(layout.length,`${className} needs an explicit layout and nonzero spacing`);
    assert.ok(layout.some(rule=>/minmax\(\s*0\s*,/.test(rule.body)||/flex-wrap\s*:\s*wrap/.test(rule.body)),`${className} needs shrinkable/wrapping columns`);
  }
});

test('long number and currency values can wrap and retain readable numeric alignment',()=>{
  for(const className of ['ss-overview-line','ss-overview-row']){
    const value=matches(new RegExp('\\.'+className+'[^{}]*>\\s*b\\b')).filter(base);
    assert.ok(value.length,`${className} value rule missing`);
    const body=value.map(rule=>rule.body).join(';');
    assert.match(body,/text-align\s*:\s*(?:right|end)/);assert.match(body,/overflow-wrap\s*:\s*(?:anywhere|break-word)/);
    assert.match(body,/font-variant-numeric\s*:\s*tabular-nums/);assert.match(body,/min-width\s*:\s*0/);
    assert.doesNotMatch(body,/white-space\s*:\s*nowrap|text-overflow\s*:\s*ellipsis/);
  }
});

test('CSS does not force hidden views open, change details state or disable card controls',()=>{
  for(const rule of rules){
    if(rule.selectors.some(selector=>/\[hidden\]/.test(selector)))assert.match(rule.body,/display\s*:\s*none\s*!important/);
    if(rule.selectors.some(selector=>/(?:^|[\s,(>+~])(?:button|summary)(?=[\s,:.)\[#>+~]|$)|\.ss-card-toggle\b/.test(selector)))assert.doesNotMatch(rule.body,/pointer-events\s*:\s*none|visibility\s*:\s*hidden|display\s*:\s*none/);
    assert.doesNotMatch(rule.body,/content\s*:\s*['"][^'"]*[0-9][^'"]*['"]/,'CSS must not manufacture quantities or labels');
  }
  assert.doesNotMatch(css,/details\s*:\s*not\(\s*\[open\]\s*\)[^{}]*>\s*\*/);
  const header=read('stock_order_header.js'),live=read('stock_live_sales_cards.js');
  assert.match(header,/data-stock-card-toggle/);assert.match(header,/aria-expanded/);
  for(const source of [header,live]){
    assert.match(source,/data-stock-card-navigate/);assert.match(source,/ss-card-detail-content/);assert.match(source,/hidden/);
  }
  // A route button takes focus to an existing destination; it is not itself a disclosure.
  assert.doesNotMatch(live,/<button[^>]*data-stock-card-navigate[^>]*aria-expanded/);
});

test('narrow displays receive a single-column card layout and avoid fixed-height clipped values',()=>{
  assert.ok(rules.some(rule=>rule.contexts.some(context=>/@media[^{}]*max-width\s*:\s*(?:[3-9]\d{2})px/.test(context))&&rule.selectors.some(selector=>/\.ss-kpis\b/.test(selector))&&/grid-template-columns\s*:\s*(?:minmax\(0\s*,\s*1fr\)|1fr)/.test(rule.body)));
  for(const rule of matches(/\.ss-overview-(?:line|row|quantity)\b/))assert.doesNotMatch(rule.body,/(?:^|;)\s*(?:height|max-height)\s*:\s*\d+(?:px|rem|em)|text-overflow\s*:\s*ellipsis/);
});

test('opaque fallback and reduced-transparency presentation keep content available without blur',()=>{
  const reduce=rules.filter(rule=>rule.contexts.some(context=>/prefers-reduced-transparency\s*:\s*reduce/.test(context)));
  assert.ok(reduce.length);assert.ok(reduce.some(rule=>/backdrop-filter\s*:\s*none/.test(rule.body)));
  assert.ok(reduce.some(rule=>/background(?:-color)?\s*:\s*#[0-9a-f]{3,6}\b/i.test(rule.body)));
  assert.ok(rules.some(rule=>rule.contexts.some(context=>/@supports\s+not/.test(context))&&/background(?:-color)?\s*:\s*#[0-9a-f]{3,6}\b/i.test(rule.body)),'unsupported blur requires opaque fallback');
});

test('opaque card fallback selectors are not weaker than the base glass selector',()=>{
  const cards=matches(/\.ss-kpi\[data-stock-card\]/),backgrounds=cards.filter(rule=>/background\s*:\s*linear-gradient/.test(rule.body)&&base(rule));
  const specificity=selector=>[...(selector.matchAll(/#[\w-]+/g))].length*1000+[...(selector.matchAll(/\[[^\]]+\]|\.[\w-]+/g))].length*10+(selector.startsWith('body')?1:0);
  assert.ok(backgrounds.length);
  const strongest=Math.max(...backgrounds.flatMap(rule=>rule.selectors.map(specificity)));
  for(const mode of [/@supports\s+not/,/prefers-reduced-transparency/,/forced-colors/]){
    const fallbacks=cards.filter(rule=>rule.contexts.some(context=>mode.test(context))&&/background\s*:/.test(rule.body));
    assert.ok(fallbacks.length,String(mode));
    assert.ok(fallbacks.some(rule=>rule.selectors.some(selector=>specificity(selector)>=strongest)),`opaque override loses specificity: ${mode}`);
  }
});

test('glass sheet is loaded exactly once after premium styles in both existing entries',()=>{
  for(const entry of ['stock_manager.html','stock_report.html']){
    const html=read(entry),links=[...html.matchAll(/<link\b[^>]*href=['"]([^'"]+)['"][^>]*>/g)].map(match=>match[1]);
    const glass=links.filter(href=>/^stock_cards_glass\.css\?v=/.test(href));assert.equal(glass.length,1,entry);
    assert.ok(links.indexOf(glass[0])>links.findIndex(href=>/^stock_premium\.css(?:\?|$)/.test(href)),entry);
  }
});

test('synthetic existing stock card DOM retains all four cards, values and hidden detail controls',()=>{
  const require=createRequire(import.meta.url),header=require('../stock_order_header.js');
  const source={reportDate:'2030-01-02',revision:'7',rows:[{key:'synthetic',w:1220,l:2440,t:2.5,unit:'sheet',grade:'AAA',qty:123,freeQty:45,committedQty:78}]},before=structuredClone(source);
  const warehouse=header.warehouseProjection(source),html=header.render(null,new Set(),warehouse);
  for(const id of ['physical','sold','reserved','free'])assert.match(html,new RegExp(`data-stock-card="${id}"`));
  assert.match(html,/<strong>123<\/strong>/);assert.match(html,/<strong>45<\/strong>/);
  assert.match(html,/id="ss-card-details-physical" hidden/);assert.match(html,/id="ss-card-details-free" hidden/);
  assert.deepEqual(source,before);
});
