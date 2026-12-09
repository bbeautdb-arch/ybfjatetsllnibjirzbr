import {readFileSync,readdirSync} from 'node:fs';
import {Script} from 'node:vm';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const files=readdirSync(new URL('../',import.meta.url)).filter(f=>/\.(html|js)$/.test(f));
const portalBase='https://bbeautdb-arch.github.io/ybfjatetsllnibjirzbr/';
const readPublic=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
assert(readPublic('portal_logout.html').includes(portalBase+'login.html'),'Logout must return to the migrated portal');
assert(readPublic('stock_shared.js').includes(portalBase+'login.html?reauth=1'),'Stock reauthentication must keep its query on the migrated portal');
for(const name of ['stock_shared.js','stock_sales_export.js'])assert(readPublic(name).includes(portalBase+'stock_manager.html'),'Stock export source URL must use migrated portal: '+name);
assert(!readPublic('stock_summary.js').includes('<br>'+portalBase.replace('https://','')+'stock_manager.html'),'Stock summary footer must omit the visible portal URL as requested');
const workflow=readFileSync(new URL('../.github/workflows/static.yml',import.meta.url),'utf8');
assert(readFileSync(new URL('../login-bg.png',import.meta.url)).length>0,'Missing login background');
assert(workflow.includes('cp ./login-bg.png _site/'),'Login background excluded from deployment');
const stockPage=readFileSync(new URL('../stock_manager.html',import.meta.url),'utf8');
const prepLink=stockPage.match(/<a\b[^>]*id="stock-preparation-link"[^>]*>/)?.[0];
assert(prepLink,'Stock Manager needs a preparation report link');
assert(prepLink.includes('href="https://aaf-sales-stock-preparation.bbeautybbsoraai.chatgpt.site/"'),'Preparation link must use the approved online destination');
assert(prepLink.includes('target="_blank"')&&prepLink.includes('rel="noopener noreferrer"'),'Preparation link must safely keep Stock Manager open');
for(const file of files){
 const source=readFileSync(new URL('../'+file,import.meta.url),'utf8');
 assert(!source.includes('bbeautdb-arch.github.io/'+'AAF-System/'),'Legacy portal URL in public runtime: '+file);
 assert(!/AAF_PLAN_SECRET|const API_SECRET|const LOG_SECRET|password\s*:\s*['"][^'"]+/.test(source),'Public secret in '+file);
 if(file==='stock_sales04_native.js')execFileSync(process.execPath,['--input-type=module','--check'],{input:source});
 else if(file.endsWith('.js'))new Script(source,{filename:file});
 else for(const match of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(!/\bsrc=|application\/(ld\+)?json/.test(match[1])&&match[2].trim())new Script(match[2],{filename:file});}
 for(const match of source.matchAll(/(?:href|src)=["']([\w.-]+\.(?:html|js))["']/g))assert(files.includes(match[1]),'Broken local link '+file+' -> '+match[1]);
}
for(const name of ['history_database','sales_analytics','production_plan']){
 const source=readFileSync(new URL('../'+name+'.html',import.meta.url),'utf8');
 assert(source.length<3000&&source.includes('portal-loader.js'),'Protected page is not a loader: '+name);
 assert(!/DB_STATS|CUST_MONTHLY|HISTORICAL_IMPORT/.test(source),'Private data in public '+name);
}
console.log(`Public checks passed: ${files.length} files, syntax, local links, protected loaders and secrets.`);
