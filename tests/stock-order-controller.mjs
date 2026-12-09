import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {salesOnlyFixture} from './stock-sales-only-fixture.mjs';
const require=createRequire(import.meta.url);
const core=require('../stock_review_notes_bridge.js');
const header=require('../stock_order_header.js');
const {createNotesService,boot}=require('../stock_order_controller.js');
const copy=v=>JSON.parse(JSON.stringify(v));
const key='2|A|100|200|sheet';
const changes=[{key,before:'synthetic before',after:'synthetic after'}];
function fixture(){return {stock:{ok:true,revision:1,exchangeRate:30,report:{reportDate:'2026-01-01'},sellablePlan:{month:'2026-01'},rows:[{key:'w100_l200_t2_gA',w:100,l:200,t:2,grade:'A',unit:'sheet',qty:10,freeQty:3,committedQty:7,note:'protected',followup:'protected tracking',priceObj:{price:5,currency:'THB'}}]},catalog:{ok:true,revision:1,catalogRevision:2,stockReportDate:'2026-01-01',permissions:{pricesAndNotes:true},widgetState:{privateContent:{version:3,context:'aaf-sales-stock-preview|free-price-catalog',fx:30,prices:{[key]:5},currencies:{[key]:'THB'},notesByThickness:{},notesBySpec:{[key]:'synthetic before'},savedAt:'2026-01-01T00:00:00Z'}}}};}
function service(){
  const data=fixture(),calls=[];let identity='same',hook=null;
  const request=async(suffix,payload)=>{calls.push({suffix,payload:payload&&copy(payload)});if(hook)await hook(suffix,payload);if(payload){assert.equal(payload.expectedRevision,data.stock.revision);assert.equal(payload.expectedCatalogRevision,data.catalog.catalogRevision);data.stock.revision++;data.catalog.revision++;
    if(payload.action==='saveSalesAnnotations'){
      assert.equal(payload.reportDate,data.stock.report.reportDate);data.stock.updatedAt='2026-01-01T01:00:00Z';
      if(payload.notesChanges.length){data.catalog.catalogRevision++;for(const c of payload.notesChanges)data.catalog.widgetState.privateContent.notesBySpec[c.key]=c.after;data.catalog.widgetState.privateContent.savedAt=data.stock.updatedAt;}
      for(const c of payload.followupChanges)Object.assign(data.stock.rows.find(r=>r.key===c.rawKey),{followup:c.after,followupBy:'synthetic-author',followupAt:data.stock.updatedAt});
      return {ok:true,revision:data.stock.revision,catalogRevision:data.catalog.catalogRevision,updatedAt:data.stock.updatedAt,savedNoteCount:payload.notesChanges.length,savedFollowupCount:payload.followupChanges.length};
    }
    assert.equal(payload.action,'saveSalesNotes');data.catalog.catalogRevision++;Object.assign(data.catalog.widgetState.privateContent.notesBySpec,payload.notesBySpec);data.catalog.widgetState.privateContent.savedAt='2026-01-01T01:00:00Z';}return copy(suffix.includes('catalog')||payload?data.catalog:data.stock);};
  const api=createNotesService({core,scope:()=>identity,request,now:()=>1});
  return{api,data,calls,setScope:s=>identity=s,setHook:h=>hook=h};
}
test('notes only write uses fresh dual CAS and preserves every protected row/catalog field',async()=>{
  const h=service(),before=copy(h.data);const result=await h.api.saveNotes(changes);
  assert.equal(result.notesBySpec[key],'synthetic after');assert.equal(result.revision,2);assert.equal(result.catalogRevision,3);
  assert.deepEqual(h.data.stock.rows,before.stock.rows);assert.deepEqual(h.data.stock.sellablePlan,before.stock.sellablePlan);
  const posts=h.calls.filter(c=>c.payload);assert.equal(posts.length,1);assert.deepEqual(Object.keys(posts[0].payload).sort(),['action','expectedCatalogRevision','expectedRevision','notesBySpec'].sort());
  assert(!h.api.isUncertain());
});
test('changed note, unknown product and read-only permission never POST',async()=>{
  for(const kind of ['conflict','unknown','readOnly']){const h=service();if(kind==='conflict')h.data.catalog.widgetState.privateContent.notesBySpec[key]='another user';if(kind==='readOnly')h.data.catalog.permissions.pricesAndNotes=false;await assert.rejects(h.api.saveNotes(kind==='unknown'?[{...changes[0],key:'2|B|100|200|sheet'}]:changes));assert.equal(h.calls.filter(c=>c.payload).length,0);}
});
test('uncertain write blocks repeat until an explicit fresh read verifies unchanged or saved',async()=>{
  const h=service();h.setHook(async(s,p)=>{if(p)throw Error('network');});await assert.rejects(h.api.saveNotes(changes));assert(h.api.isUncertain());await assert.rejects(h.api.saveNotes(changes),/ยืนยันผล/);assert.equal(h.calls.filter(c=>c.payload).length,1);h.setHook(null);await h.api.readNotes();assert(!h.api.isUncertain());
});
test('unexpected protected quantity mutation blocks successful readback claim',async()=>{
  const h=service();h.setHook(async(s,p)=>{if(p)h.data.stock.rows[0].qty++;});await assert.rejects(h.api.saveNotes(changes),/อ่านกลับ/);assert(h.api.isUncertain());
});
test('session changes between preflight reads prevents write',async()=>{
  const h=service();h.setHook(async()=>h.setScope('changed'));await assert.rejects(h.api.saveNotes(changes),/เซสชัน/);assert.equal(h.calls.filter(c=>c.payload).length,0);
});
const followupChanges=[{rawKey:'w100_l200_t2_gA',before:'protected tracking',after:'new synthetic tracking'}];
test('mixed notes/tracking save is atomic, uses one CAS, and preserves all quantities/prices/source fields',async()=>{
  const h=service();h.data.stock.permissions={followup:true};const before=copy(h.data);
  const result=await h.api.saveChanges({notesChanges:changes,followupChanges});assert.equal(result.revision,2);assert.equal(result.catalogRevision,3);assert.equal(result.notesBySpec[key],changes[0].after);assert.equal(result.rows[0].records[0].followup,followupChanges[0].after);
  const posts=h.calls.filter(c=>c.payload);assert.equal(posts.length,1);assert.deepEqual(posts[0].payload,{action:'saveSalesAnnotations',expectedRevision:1,expectedCatalogRevision:2,reportDate:'2026-01-01',notesChanges:changes,followupChanges});
  assert.deepEqual(h.data.catalog.widgetState.privateContent.prices,before.catalog.widgetState.privateContent.prices);assert.equal(h.data.stock.rows[0].qty,10);assert.equal(h.data.stock.rows[0].committedQty,7);assert.equal(h.data.stock.rows[0].note,'protected');assert.deepEqual(h.data.stock.sellablePlan,before.stock.sellablePlan);
});
test('followup-only save and clear retain catalog revision and require independently granted permission',async()=>{
  const h=service();h.data.stock.permissions={followup:true};h.data.catalog.permissions.pricesAndNotes=false;const catalog=copy(h.data.catalog.widgetState);
  const result=await h.api.saveChanges({notesChanges:[],followupChanges:[{...followupChanges[0],after:''}]});assert.equal(result.catalogRevision,2);assert.equal(result.rows[0].records[0].followup,'');assert.deepEqual(h.data.catalog.widgetState,catalog);
  const denied=service();await assert.rejects(denied.api.saveChanges({notesChanges:changes,followupChanges}),e=>e.code==='permission-denied');assert.equal(denied.calls.filter(c=>c.payload).length,0);
});
test('invalid/mismatched raw identities, extra fields, stale before and blank notes block entire mixed transaction',async()=>{
  for(const bundle of [{notesChanges:changes,followupChanges:[{...followupChanges[0],rawKey:key}]},{notesChanges:changes,followupChanges:[{...followupChanges[0],before:'stale'}]},{notesChanges:changes,followupChanges:[{...followupChanges[0],after:'a'.repeat(4001)}]},{notesChanges:changes,followupChanges:[{...followupChanges[0],qty:5}]},{notesChanges:[{...changes[0],after:''}],followupChanges}]){
    const h=service();h.data.stock.permissions={followup:true};await assert.rejects(h.api.saveChanges(bundle));assert.equal(h.calls.filter(c=>c.payload).length,0);assert.equal(h.data.catalog.widgetState.privateContent.notesBySpec[key],changes[0].before);
  }
});
test('combined uncertain write blocks retries until fresh GET verifies saved or unchanged, including protected fields',async()=>{
  const h=service();h.data.stock.permissions={followup:true};h.setHook(async(s,p)=>{if(p)throw Error('offline');});await assert.rejects(h.api.saveChanges({notesChanges:changes,followupChanges}));assert(h.api.isUncertain());await assert.rejects(h.api.saveChanges({notesChanges:changes,followupChanges}));assert.equal(h.calls.filter(c=>c.payload).length,1);h.setHook(null);await h.api.readNotes();assert(!h.api.isUncertain());
  const lost=service();lost.data.stock.permissions={followup:true};lost.setHook(async(s,p)=>{if(!p)return;lost.data.stock.revision++;lost.data.catalog.revision++;lost.data.catalog.catalogRevision++;lost.data.stock.updatedAt='2026-01-01T01:00:00Z';lost.data.catalog.widgetState.privateContent.savedAt=lost.data.stock.updatedAt;lost.data.catalog.widgetState.privateContent.notesBySpec[key]=changes[0].after;Object.assign(lost.data.stock.rows[0],{followup:followupChanges[0].after,followupBy:'synthetic-author',followupAt:lost.data.stock.updatedAt});throw Error('lost after commit');});
  await assert.rejects(lost.api.saveChanges({notesChanges:changes,followupChanges}));assert(lost.api.isUncertain());lost.setHook(null);const verified=await lost.api.readNotes();assert.equal(verified.notesBySpec[key],changes[0].after);assert(!lost.api.isUncertain());assert.equal(lost.calls.filter(c=>c.payload).length,1);
  const corrupt=service();corrupt.data.stock.permissions={followup:true};corrupt.setHook(async(s,p)=>{if(p)corrupt.data.stock.exchangeRate=99;});await assert.rejects(corrupt.api.saveChanges({notesChanges:changes,followupChanges}));assert(corrupt.api.isUncertain());corrupt.setHook(null);const blocked=await corrupt.api.readNotes();assert.equal(blocked.canSave,false);assert.equal(blocked.canEditFollowup,false);assert.equal(blocked.saveUnresolved,true);
});
test('read/retry cannot clear pending uncertainty while combined POST is in flight',async()=>{
  const h=service();h.data.stock.permissions={followup:true};let release,started;const wait=new Promise(r=>release=r),began=new Promise(r=>started=r);
  h.setHook(async(s,p)=>{if(p){started();await wait;}});const writing=h.api.saveChanges({notesChanges:changes,followupChanges});await began;
  await assert.rejects(h.api.readNotes(),e=>e.code==='save-blocked');await assert.rejects(h.api.saveChanges({notesChanges:changes,followupChanges}),e=>e.code==='save-blocked');assert.equal(h.calls.filter(c=>c.payload).length,1);
  release();await writing;assert(!h.api.isUncertain());assert(!h.api.isBusy());
});
class Node{constructor(){this.children=[];this.style={};this.listeners={};}append(...n){this.children.push(...n);}replaceChildren(...n){this.children=n;}setAttribute(){}addEventListener(k,v){this.listeners[k]=v;}}
function binding(month='2026-01',digit='a'){
  const source={page:9,capturedAt:month+'-01T01:00:00Z',checksum:'sha256:'+digit.repeat(64),sourceIsLive:false};
  return {revision:1,reportDate:'2026-01-01',currentMonthSold:{status:'verified-quantities',month,source},currentAllocation:{status:'verified-allocation',month,source,stock:{revision:1,reportDate:'2026-01-01',planChecksum:'sha256:'+'b'.repeat(64),planCapturedAt:month+'-01T01:05:00Z'}}};
}
function browser(){let token='synthetic-auth',clock=Date.parse('2026-01-15T00:00:00Z');const calls=[],summaries=[],mounted=[],responses=[],soldInvalidations=[],created=[];const win={Date:{now:()=>clock},document:{createElement:()=>{const n=new Node();created.push(n);return n;}},AAFStockAccess:{token:()=>token},AAFStockNotesCore:core,AAFStockSummary:{setOrderReview:(...args)=>summaries.push(args),invalidateCurrentMonthSold:()=>soldInvalidations.push(true)},AAFOrderReviewUI:{mount:(host,review,services)=>{const v={dirty:false,destroyed:false,suspensions:[],hasDirty(){return this.dirty;},update(r){this.review=r;},suspendSales(message){this.suspensions.push(message);},destroy(){this.destroyed=true;}};mounted.push({host,review,services,v});return v;}},addEventListener(){},async fetch(url,options){calls.push({url,options});const value=await responses.shift();return{status:value.status||200,ok:!value.status,json:async()=>value};}};const api=boot(win),setAccess=api.setAccess;api.setAccess=next=>setAccess({...binding(),...next});return{api,win,calls,summaries,mounted,responses,soldInvalidations,created,setToken:v=>token=v,setClock:v=>clock=Date.parse(v)};}
const report=(b=binding())=>({ok:true,revision:b.revision,stockReportDate:b.reportDate,availableMonths:[b.currentMonthSold.month],selectedMonth:b.currentMonthSold.month,review:{metadata:{month:b.currentMonthSold.month},rows:[]},readModel:{kind:'current-month-order-review',status:'verified',sourceIsLive:false,queueApplied:false,source:{...b.currentMonthSold.source,month:b.currentMonthSold.month},stock:{...b.currentAllocation.stock},warning:'verified captured source, not live'}});
async function unlockBrowser(h){
  const f=fixture(),annotationAccess={eligible:true,unlocked:true,expiresAt:'2026-01-15T00:30:00Z',message:''};
  f.stock.permissions={followup:true};f.catalog.permissions.annotations=true;f.stock.annotationAccess=annotationAccess;f.catalog.annotationAccess=annotationAccess;
  h.responses.push({ok:true,unlockToken:'synthetic-grant-not-a-real-secret',annotationAccess},f.stock,f.catalog);
  await h.mounted[0].services.unlockAnnotations('synthetic-code-not-a-real-secret');
  assert.equal(h.mounted[0].services.getAnnotationAccess().unlocked,true);
}
function authenticatedOwnerFixture(){
  const f=fixture(),annotationAccess={eligible:true,unlocked:false,expiresAt:null,message:'Synthetic staff code required'};
  f.stock.actor={username:'admin',role:'admin',owner:true};f.stock.permissions={note:true,followup:true,adjust:true};
  f.stock.annotationAccess=annotationAccess;f.catalog.annotationAccess=annotationAccess;f.catalog.permissions.annotations=false;
  return f;
}
async function mountOwner(h,f=authenticatedOwnerFixture(),extra={}){
  h.api.setAccess({...binding(),ok:f.stock.ok,actor:f.stock.actor,permissions:f.stock.permissions,annotationAccess:f.stock.annotationAccess,...extra});
  h.responses.push(report());await h.api.attach(new Node());return h.mounted[0].services;
}
test('contextual account entry delegates only an explicit clean read-only action to existing access exit without copying credentials or writing',async()=>{
  const h=browser();let exits=0;h.win.AAFStockAccess.exit=()=>{exits++;return true;};
  const services=await mountOwner(h,authenticatedOwnerFixture(),{notesReadOnly:true}),beforeCalls=h.calls.length,token=h.win.AAFStockAccess.token();
  assert.equal(services.getAnnotationAccess().eligible,false);assert.equal(services.useNormalAccount(),true);assert.equal(exits,1);assert.equal(h.calls.length,beforeCalls);assert.equal(h.win.AAFStockAccess.token(),token);assert.equal(h.mounted[0].v.destroyed,false);
  h.mounted[0].v.dirty=true;assert.throws(()=>services.useNormalAccount(),e=>e.code==='draft-pending');assert.equal(exits,1);assert.equal(h.mounted[0].v.dirty,true);
  h.mounted[0].v.dirty=false;h.mounted[0].v.hasPendingAnnotationWork=()=>true;assert.throws(()=>services.useNormalAccount(),e=>e.code==='draft-pending');assert.equal(exits,1,'unconfirmed import or save stays in current page');
  h.mounted[0].v.hasPendingAnnotationWork=()=>false;delete h.win.AAFStockAccess.exit;assert.throws(()=>services.useNormalAccount(),e=>e.code==='account-entry-unavailable');assert.equal(h.calls.length,beforeCalls);
  const owner=browser();let ownerExits=0;owner.win.AAFStockAccess.exit=()=>{ownerExits++;};const ownerServices=await mountOwner(owner);assert.equal(ownerServices.useNormalAccount(),false);assert.equal(ownerExits,0);assert.equal(ownerServices.getAnnotationAccess().owner,true);
});
test('root controller accepts verified owner without staff code, revalidates dual CAS and commits annotations once with no unlock header',async()=>{
  const h=browser(),f=authenticatedOwnerFixture(),before=copy(f),services=await mountOwner(h,f);
  assert.equal(services.getAnnotationAccess().owner,true);assert.equal(services.getAnnotationAccess().unlocked,true);
  h.responses.push(copy(f.stock),copy(f.catalog));const initial=await services.readNotes();
  assert.equal(initial.canSave,true);assert.equal(initial.canEditFollowup,true);assert.equal(f.catalog.permissions.annotations,false);
  const after=copy(f),updatedAt='2026-01-15T00:01:00Z';
  after.stock.revision=2;after.stock.updatedAt=updatedAt;
  Object.assign(after.stock.rows[0],{followup:followupChanges[0].after,followupBy:'admin',followupAt:updatedAt});
  after.catalog.revision=2;after.catalog.catalogRevision=3;
  after.catalog.widgetState.privateContent.notesBySpec[key]=changes[0].after;after.catalog.widgetState.privateContent.savedAt=updatedAt;
  const start=h.calls.length;
  h.responses.push(copy(f.stock),copy(f.catalog),{ok:true,revision:2,catalogRevision:3,updatedAt,savedNoteCount:1,savedFollowupCount:1},after.stock,after.catalog);
  const saved=await services.saveChanges({notesChanges:changes,followupChanges});
  assert.equal(saved.canSave,true);assert.equal(saved.notesBySpec[key],changes[0].after);assert.equal(saved.rows[0].records[0].followup,followupChanges[0].after);
  const saveCalls=h.calls.slice(start);assert.deepEqual(saveCalls.map(c=>c.options.method),['GET','GET','POST','GET','GET']);
  assert.equal(saveCalls[0].url.endsWith('/api/aaf/stock'),true);assert.match(saveCalls[1].url,/\?view=salesReport&catalogOnly=1$/);
  assert.deepEqual(JSON.parse(saveCalls[2].options.body),{action:'saveSalesAnnotations',expectedRevision:1,expectedCatalogRevision:2,reportDate:'2026-01-01',notesChanges:changes,followupChanges});
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,1);
  assert(h.calls.every(c=>!Object.hasOwn(c.options.headers,'X-AAF-Annotation-Unlock')),'owner never acquires or sends a shared code grant');
  assert.equal(JSON.stringify(f),JSON.stringify(before),'synthetic input and protected values remain unchanged');
  assert.equal(after.stock.rows[0].qty,before.stock.rows[0].qty);assert.deepEqual(after.catalog.widgetState.privateContent.prices,before.catalog.widgetState.privateContent.prices);
});
test('root GET revokes prior owner proof before POST if current identity, permission or authentication no longer verifies',async()=>{
  for(const kind of ['staff','missing-actor','revoked-permission','401','403']){
    const h=browser(),f=authenticatedOwnerFixture(),services=await mountOwner(h,f);h.mounted[0].v.dirty=true;
    const current=copy(f.stock);
    if(kind==='staff')current.actor={username:'synthetic-sales',role:'stock_sales',owner:false};
    if(kind==='missing-actor')delete current.actor;
    if(kind==='revoked-permission')current.permissions.note=false;
    if(kind==='401'||kind==='403')h.responses.push({status:Number(kind),ok:false});else h.responses.push(current,copy(f.catalog));
    await assert.rejects(services.saveChanges({notesChanges:changes,followupChanges}));
    assert.equal(h.calls.filter(c=>c.options.method==='POST').length,0,kind);
    assert.equal(services.getAnnotationAccess().unlocked,false,kind);assert.notEqual(services.getAnnotationAccess().owner,true,kind);
    assert.equal(h.mounted[0].v.destroyed,false,kind+' retains existing draft');assert.equal(h.api.isDirty(),true,kind);
  }
});
test('owner proof does not override standalone read-only mode and a code-less owner POST rejection locks subsequent attempts',async()=>{
  const h=browser(),f=authenticatedOwnerFixture(),services=await mountOwner(h,f,{notesReadOnly:true});
  assert.equal(services.getAnnotationAccess().unlocked,false);assert.equal(services.getAnnotationAccess().owner,false);
  h.responses.push(copy(f.stock),copy(f.catalog));const snapshot=await services.readNotes();assert.equal(snapshot.canSave,false);assert.equal(snapshot.canEditFollowup,false);
  h.responses.push(copy(f.stock),copy(f.catalog));await assert.rejects(services.saveChanges({notesChanges:changes,followupChanges}),e=>e.code==='read-only');
  assert.equal(h.calls.filter(c=>c.options.method==='POST').length,0);
  const denied=browser(),deniedServices=await mountOwner(denied,f);denied.mounted[0].v.dirty=true;
  denied.responses.push(copy(f.stock),copy(f.catalog),{status:403,ok:false});
  await assert.rejects(deniedServices.saveChanges({notesChanges:changes,followupChanges}),e=>e.code==='permission-denied');
  assert.equal(deniedServices.getAnnotationAccess().unlocked,false);assert.equal(denied.api.isDirty(),true);
  const count=denied.calls.length;await assert.rejects(deniedServices.saveChanges({notesChanges:changes,followupChanges}),e=>e.code==='permission-denied');
  assert.equal(denied.calls.length,count,'no automatic retry or use of cached owner proof');
});
test('authorized overview is GET only, same month and no-store; reattach preserves drafts',async()=>{
  const h=browser();h.api.setAccess({revision:1,reportDate:'2026-01-01'});h.responses.push(report());await h.api.attach(new Node());assert.equal(h.mounted.length,1);assert.equal(h.calls[0].options.method,'GET');assert.equal(h.calls[0].options.cache,'no-store');assert.equal(h.calls[0].options.headers.Authorization,'Bearer synthetic-auth');assert(!h.calls[0].url.includes('synthetic-auth'));h.mounted[0].v.dirty=true;await h.api.attach(new Node());assert.equal(h.mounted.length,1);assert(h.api.isDirty());assert.equal(h.api.selectMonth('2026-02'),false);
});
test('saved registry binding follows accepted stock and refreshes independently after a report update',async()=>{
  const h=browser(),a=binding();h.api.setAccess(a);h.responses.push(report(a));await h.api.attach(new Node());
  const v=h.mounted[0].v,identities=[];let reads=0;
  v.setStockIdentity=identity=>identities.push(identity);v.refreshNotes=async()=>{reads++;};
  const b=copy(a);b.revision=2;b.currentAllocation.stock.revision=2;
  h.responses.push(report(b));await h.api.syncCurrentSource(b);
  assert.deepEqual(identities.at(-1),{revision:2,reportDate:b.reportDate});assert.equal(reads,1);
  await h.api.syncCurrentSource(b);assert.equal(reads,1,'unchanged polling does not add notes/registry reads');
  v.dirty=true;const c=copy(b);c.revision=3;c.currentAllocation.stock.revision=3;
  await h.api.syncCurrentSource(c);
  assert.deepEqual(identities.at(-1),{revision:3,reportDate:c.reportDate},'old registry invalidated even when a draft delays sales refresh');
  assert.equal(reads,1);assert.equal(v.dirty,true);assert(h.calls.every(call=>call.options.method==='GET'));
});
test('invalid month/revision and denied auth cannot paint private review',async()=>{
  for(const value of [{...report(),revision:2},{...report(),selectedMonth:'2026-02'},{status:403,ok:false}]){const h=browser();h.api.setAccess({revision:1,reportDate:'2026-01-01'});h.responses.push(value);await h.api.attach(new Node());assert.equal(h.mounted.length,0);assert(!h.summaries.some(([r])=>r));}
});
test('stale async reply after invalidation cannot restore private report',async()=>{
  const h=browser();let resolve;h.api.setAccess({revision:1,reportDate:'2026-01-01'});h.responses.push(new Promise(r=>resolve=r));const p=h.api.attach(new Node());h.api.invalidate('expired');resolve(report());await p;assert.equal(h.mounted.length,0);assert(!h.summaries.some(([r])=>r));assert.equal(h.soldInvalidations.length,1);
});
test('auth failures, account changes and logout clear the independent current sold card',async()=>{
  for(const status of [401,403]){
    const h=browser();h.api.setAccess({revision:1,reportDate:'2026-01-01'});h.responses.push({status,ok:false});await h.api.attach(new Node());assert.equal(h.soldInvalidations.length,1);
  }
  for(const token of ['', 'different-user']){
    const h=browser();h.api.setAccess({revision:1,reportDate:'2026-01-01'});h.responses.push(report());await h.api.attach(new Node());h.setToken(token);h.api.setAccess({revision:1,reportDate:'2026-01-01'});assert.equal(h.soldInvalidations.length,1);
  }
});
test('403 POST and same-credential 401 retain dirty UI; no automatic repeat or prior-account restoration',async()=>{
  for(const status of [403,401]){
    const h=browser();h.api.setAccess({revision:1,reportDate:'2026-01-01'});h.responses.push(report());await h.api.attach(new Node());h.mounted[0].v.dirty=true;
    await unlockBrowser(h);
    const f=fixture();f.stock.permissions={followup:true};h.responses.push(f.stock,f.catalog,{status,ok:false});
    await assert.rejects(h.mounted[0].services.saveChanges({notesChanges:changes,followupChanges}));assert.equal(h.mounted[0].v.destroyed,false);assert(h.api.isDirty());if(status===403)assert(!h.api.isSaving());
    const calls=h.calls.length;if(status===401){await assert.rejects(h.mounted[0].services.readNotes());assert.equal(h.calls.length,calls);}
    h.setToken('different-user');h.api.setAccess({revision:1,reportDate:'2026-01-01'});assert.equal(h.mounted[0].v.destroyed,true);assert.equal(h.api.isDirty(),false);
  }
});
test('401 on preflight or post-write readback retains drafts but actual logout destroys them',async()=>{
  for(const phase of ['preflight','readback']){
    const h=browser();h.api.setAccess({revision:1,reportDate:'2026-01-01'});h.responses.push(report());await h.api.attach(new Node());h.mounted[0].v.dirty=true;
    await unlockBrowser(h);
    const f=fixture();f.stock.permissions={followup:true};
    if(phase==='preflight')h.responses.push({status:401,ok:false});else h.responses.push(f.stock,f.catalog,{ok:true,revision:2,catalogRevision:3,updatedAt:'2026-01-01T01:00:00Z',savedNoteCount:1,savedFollowupCount:1},{status:401,ok:false});
    await assert.rejects(h.mounted[0].services.saveChanges({notesChanges:changes,followupChanges}));assert.equal(h.mounted[0].v.destroyed,false);assert(h.api.isDirty());assert.equal(h.calls.filter(c=>c.options.method==='POST'&&JSON.parse(c.options.body).action!=='unlockSalesAnnotations').length,phase==='preflight'?0:1);
    h.setToken('');h.api.invalidate('logout');assert.equal(h.mounted[0].v.destroyed,true);assert(!h.api.isDirty());
  }
});
test('read-only standalone snapshot suppresses both notes and followup editing',async()=>{
  const h=browser();h.api.setAccess({revision:1,reportDate:'2026-01-01',notesReadOnly:true});h.responses.push(report());await h.api.attach(new Node());const f=fixture();f.stock.permissions={followup:true};h.responses.push(f.stock,f.catalog);
  const snapshot=await h.mounted[0].services.readNotes();assert.equal(snapshot.canSave,false);assert.equal(snapshot.canEditFollowup,false);
});

test('current Bangkok month is the default; only explicitly offered historical months can be selected',async()=>{
  const h=browser();h.api.setAccess(binding());h.responses.push(report());await h.api.attach(new Node());
  assert.match(h.calls[0].url,/\?view=orderReview&month=2026-01$/);assert.equal(h.api.selectMonth('2025-12'),false);
  assert(h.created.some(n=>n.textContent==='สรุปยอดขาย · มกราคม 2569'));
  for(const mutate of [d=>d.selectedMonth='2025-12',d=>d.review.metadata.month='2025-12',d=>d.review.financial={metadata:{month:'2025-12'}},d=>d.readModel.source.month='2025-12',d=>d.readModel.source.checksum='sha256:'+'c'.repeat(64),d=>d.readModel.stock.planChecksum='sha256:'+'c'.repeat(64)]){
    const b=browser(),value=report();mutate(value);b.api.setAccess(binding());b.responses.push(value);await b.api.attach(new Node());assert.equal(b.mounted.length,0);assert(!b.summaries.some(([r])=>r));
  }
});
test('same-revision source changes coalesce and stale source replies cannot overwrite the current pair',async()=>{
  const h=browser(),a=binding(),b=binding('2026-01','c');h.api.setAccess(a);h.responses.push(report(a));await h.api.attach(new Node());
  const count=h.calls.length;await h.api.syncCurrentSource(a);await h.api.syncCurrentSource(a);assert.equal(h.calls.length,count,'unchanged stock/source does not add GETs');
  let release;h.responses.push(new Promise(resolve=>release=resolve));const old=h.api.syncCurrentSource(b);await h.api.syncCurrentSource(b);assert.equal(h.calls.length,count+1,'same source in-flight is coalesced');
  const c=binding('2026-01','d');h.responses.push(report(c));await h.api.syncCurrentSource(c);release(report(b));await old;
  assert.equal(h.mounted[0].v.review.readModel.source.checksum,c.currentMonthSold.source.checksum);assert.equal(h.summaries.at(-1)[1].source.checksum,c.currentMonthSold.source.checksum);
  const recaptured=JSON.parse(JSON.stringify(c));recaptured.currentMonthSold.source.capturedAt='2026-01-02T01:00:00Z';recaptured.currentAllocation.source.capturedAt=recaptured.currentMonthSold.source.capturedAt;
  h.responses.push(report(recaptured));const before=h.calls.length;await h.api.syncCurrentSource(recaptured);assert.equal(h.calls.length,before+1,'capture identity changes refresh lower even if checksum and revision stay equal');
  assert.equal(h.mounted[0].v.review.readModel.source.capturedAt,recaptured.currentMonthSold.source.capturedAt);
});
test('Bangkok rollover hides November with dirty drafts and rejects late November at unchanged stock revision',async()=>{
  const h=browser(),nov=binding('2026-11');h.setClock('2026-11-30T16:59:59Z');h.api.setAccess(nov);h.responses.push(report(nov));await h.api.attach(new Node());
  const view=h.mounted[0].v;view.dirty=true;h.setClock('2026-11-30T17:00:00Z');assert.equal(h.api.checkCurrentMonth(),true);
  assert.equal(view.destroyed,false);assert.equal(view.dirty,true);assert.match(view.suspensions.at(-1),/2026-12/);assert.equal(h.summaries.at(-1)[0],null);
  const late=browser();late.setClock('2026-11-30T16:59:59Z');late.api.setAccess(nov);let release;late.responses.push(new Promise(resolve=>release=resolve));const request=late.api.attach(new Node());
  late.setClock('2026-11-30T17:00:00Z');release(report(nov));await request;assert.equal(late.mounted.length,0);assert(!late.summaries.some(([r])=>r));
  const dec=binding('2026-12');late.setClock('2026-12-02T00:00:00Z');late.responses.push(report(dec));await late.api.syncCurrentSource(dec);assert.equal(late.mounted.length,1);assert.match(late.calls.at(-1).url,/month=2026-12$/);
});
test('pending current data stays unknown; dirty edits started during a source read are retained and never rebuilt',async()=>{
  const h=browser(),a=binding();h.api.setAccess(a);h.responses.push({...report(),review:null,readModel:{...report().readModel,status:'pending',warning:'current evidence unavailable'}});await h.api.attach(new Node());assert.equal(h.mounted.length,0);assert(!h.summaries.some(([r])=>r));
  const b=binding('2026-01','c');h.responses.push(report(b));await h.api.syncCurrentSource(b);const view=h.mounted[0].v;
  const c=binding('2026-01','d');let release;h.responses.push(new Promise(resolve=>release=resolve));const request=h.api.syncCurrentSource(c);view.dirty=true;release(report(c));await request;
  assert.equal(view.destroyed,false);assert.equal(view.review,undefined,'incoming data must not rebuild a dirty view');assert(view.suspensions.length>0);assert.equal(h.summaries.at(-1)[0],null);
  view.dirty=false;h.responses.push(report(c));await h.api.syncCurrentSource(c);assert.equal(view.review.readModel.source.checksum,c.currentMonthSold.source.checksum);
});
test('lower refresh delegates to the existing central refresh handler, without a separate review-only request',async()=>{
  const h=browser();h.api.setAccess(binding());h.responses.push(report());await h.api.attach(new Node());let central=0;
  h.api.setRefreshHandler(()=>{central++;});const count=h.calls.length;h.created.find(n=>n.textContent==='โหลดข้อมูลเดือนที่เลือก').listeners.click();assert.equal(central,1);assert.equal(h.calls.length,count);
});
test('older backend422 for current lower review is a Thai pending state, not an October fallback or top allocation invalidation',async()=>{
  const h=browser();h.api.setAccess(binding());h.responses.push({status:422,ok:false});await h.api.attach(new Node());
  assert.equal(h.mounted.length,0);assert.equal(h.soldInvalidations.length,0);assert(h.created.some(n=>/เดือนที่เลือกยังไม่มีชุดข้อมูลที่ตรวจครบ ไม่ใช้เดือนอื่นแทน/.test(n.textContent||'')));
  assert.equal(h.calls.length,1);assert.match(h.calls[0].url,/month=2026-01$/);assert.equal(h.calls[0].options.method,'GET');assert(!h.summaries.some(([review])=>review));
});

test('verified source-only sales mounts with allocation pending and does not invalidate saved stock or POST',async()=>{
  const h=browser(),f=salesOnlyFixture('2026-01');h.win.AAFOrderHeader=header;h.api.setAccess(f.binding);h.responses.push(f.envelope);await h.api.attach(new Node());
  assert.equal(h.mounted.length,1);assert.equal(h.mounted[0].review.readModel.status,'verified-sales-only');assert.equal(h.mounted[0].review.rows.length,7);assert.equal(h.soldInvalidations.length,0);assert(h.calls.every(c=>c.options.method==='GET'));assert(h.summaries.some(([r])=>r?.rows?.length===7));
  h.mounted[0].v.dirty=true;await h.api.attach(new Node());assert.equal(h.mounted.length,1);assert(h.api.isDirty());
});
test('embedded successful review requests compact chrome and moves normal source text into collapsed-view data',async()=>{
  const h=browser(),f=salesOnlyFixture('2026-01');h.win.AAFOrderHeader=header;h.api.setAccess(f.binding);h.responses.push(f.envelope);const slot=new Node();await h.api.attach(slot);
  const status=slot.children[0].children[1];assert.equal(status.hidden,true);assert.equal(status.textContent,'');assert.equal(h.mounted[0].services.compactChrome,true);
  assert.match(h.mounted[0].review.displaySourceNote,/เดือน 2026-01/);assert.match(h.mounted[0].review.displaySourceNote,/อ่านส่วนกลาง/);assert.equal(f.review.displaySourceNote,undefined,'do not mutate source evidence');
  assert(h.created.some(n=>n.textContent==='โหลดข้อมูลเดือนที่เลือก'));assert(h.created.some(n=>n.textContent==='สรุปยอดขาย · มกราคม 2569'));
});
test('compact controller status remains visible for source mismatch, unavailable month, network and authorization failures',async()=>{
  for(const mode of ['mismatch','pending','401','403','network']){
    const h=browser(),f=salesOnlyFixture('2026-01'),slot=new Node();h.win.AAFOrderHeader=header;h.api.setAccess(f.binding);
    if(mode==='mismatch'){f.envelope.readModel.source.checksum='sha256:'+'c'.repeat(64);h.responses.push(f.envelope);}
    else if(mode==='pending')h.responses.push({...f.envelope,review:null,readModel:{...f.readModel,status:'pending',warning:'synthetic current source pending'}});
    else if(mode==='network')h.win.fetch=async()=>{throw Error('synthetic network error');};else h.responses.push({status:Number(mode),ok:false});
    await h.api.attach(slot);const status=slot.children[0].children[1];assert.equal(status.hidden,false,mode);assert(status.textContent.length>0);assert.equal(h.mounted.length,0);
  }
});
test('sales-only response still requires exact current source, current stock revision and null allocation',async()=>{
  for(const mutate of [f=>f.envelope.selectedMonth='2025-12',f=>f.envelope.readModel.source.checksum='sha256:'+'c'.repeat(64),f=>f.envelope.revision++,f=>f.review.rows[1].shortage=0,f=>f.readModel.stock={},f=>f.review.metadata.month='2025-12',f=>f.review.summary.allocated=0]){
    const h=browser(),f=salesOnlyFixture('2026-01');h.win.AAFOrderHeader=header;mutate(f);h.api.setAccess(f.binding);h.responses.push(f.envelope);await h.api.attach(new Node());assert.equal(h.mounted.length,0);assert(!h.summaries.some(([r])=>r));
  }
});
test('sales-only source refresh at unchanged revision rejects old reply and preserves dirty drafts across Bangkok rollover',async()=>{
  const h=browser(),a=salesOnlyFixture('2026-11','a'),b=salesOnlyFixture('2026-11','c');h.win.AAFOrderHeader=header;h.setClock('2026-11-30T16:59:59Z');h.api.setAccess(a.binding);
  let resolve;h.responses.push(new Promise(r=>resolve=r));const first=h.api.attach(new Node());h.responses.push(b.envelope);await h.api.syncCurrentSource(b.binding);resolve(a.envelope);await first;
  assert.equal(h.mounted.length,1);assert.equal(h.mounted[0].review.readModel.source.checksum,b.readModel.source.checksum);h.mounted[0].v.dirty=true;
  h.setClock('2026-11-30T17:00:00Z');assert.equal(h.api.checkCurrentMonth(),true);assert(h.api.isDirty());assert.equal(h.mounted[0].v.destroyed,false);assert.match(h.mounted[0].v.suspensions.at(-1),/เปลี่ยนเดือน/);
});
test('sales-only session expiry clears private source data and cannot accept a late response',async()=>{
  const h=browser(),f=salesOnlyFixture('2026-01');h.win.AAFOrderHeader=header;h.api.setAccess(f.binding);let resolve;h.responses.push(new Promise(r=>resolve=r));const pending=h.api.attach(new Node());h.api.invalidate('expired');resolve(f.envelope);await pending;assert.equal(h.mounted.length,0);assert(!h.summaries.some(([r])=>r));
});

// Synthetic previous-month package; not a company month-end snapshot.
const archived=()=>({ok:true,readOnly:true,revision:1,stockReportDate:'2026-01-01',availableMonths:['2026-01','2025-12'],selectedMonth:'2025-12',reviewRevision:'sha256:'+'d'.repeat(64),
  review:{metadata:{month:'2025-12',sourceSalesCapturedAt:'2025-12-20T00:00:00Z'},rows:[],queueReview:{rows:[]}},
  readModel:{kind:'dated-order-review',historical:true,selectedMonth:'2025-12',sourceCapturedAt:'2025-12-20T00:00:00Z',sourceIsLive:false,queueApplied:false,warning:'Synthetic dated snapshot, not a month-end close'}});
const monthReport=()=>({...report(),availableMonths:['2026-01','2025-12']});
const finishRead=()=>new Promise(resolve=>setImmediate(resolve));
test('Sales04 category jumps use only the already mounted authenticated and identical selected-month report',async()=>{
  const h=browser(),b=binding(),src=b.currentMonthSold.source,card={orderHeaderMonth:'2026-01',sourceChecksum:src.checksum,sourceCapturedAt:src.capturedAt};
  h.api.setAccess(b);h.responses.push(monthReport());const slot=new Node();await h.api.attach(slot);slot.children[0].isConnected=true;
  const hits=[];
  const dest=()=>({open:false,querySelector:s=>s==='summary'?{focus(){}}:null,scrollIntoView(){hits.push(this);}});
  const waiting=dest(),confirmed=dest(),nego=dest();confirmed.querySelector=s=>s==='details[data-sales-subset="waiting"]'?waiting:null;
  const mounted=h.mounted[0],dashboard={querySelector:s=>({'[data-sales-captured-at]':{},'details[data-sales-group="confirmed"]':confirmed,'details[data-sales-group="negotiation"]':nego})[s]};
  mounted.host.shadowRoot={getElementById:id=>id==='month-dashboard'?dashboard:null};
  const count=h.calls.length;
  assert.deepEqual(h.api.openSales04Group('sold',card),{ok:true});assert(confirmed.open&&waiting.open&&!nego.open);
  assert.deepEqual(h.api.openSales04Group('reserved',card),{ok:true});assert(nego.open);assert.deepEqual(hits,[waiting,nego]);
  for(const change of [{orderHeaderMonth:'2025-12'},{sourceCapturedAt:'2026-01-03'},{sourceChecksum:'sha256:'+'e'.repeat(64)}])assert.equal(h.api.openSales04Group('sold',{...card,...change}).ok,false);
  mounted.v.dirty=true;assert.equal(h.api.openSales04Group('sold',card).ok,false);assert.equal(mounted.v.dirty,true);
  mounted.v.dirty=false;h.setToken('session-changed');assert.equal(h.api.openSales04Group('sold',card).ok,false);
  assert.equal(h.calls.length,count,'no requests when navigating');assert.deepEqual(hits,[waiting,nego]);
});
test('explicit month selection is GET-only, uses the exact archive and leaves current cards unchanged',async()=>{
  const h=browser();h.api.setAccess(binding());h.responses.push(monthReport());await h.api.attach(new Node());
  const select=h.created.find(n=>n.id==='stock-review-month');assert.equal(select.value,'2026-01');assert.deepEqual(select.children.map(n=>n.value),['2026-01','2025-12']);
  const before=copy(h.summaries),invalidations=h.soldInvalidations.length;
  h.responses.push(archived());assert.equal(h.api.selectMonth('2025-12'),true);await finishRead();
  assert.equal(select.value,'2025-12');assert.equal(h.mounted[0].v.review.metadata.month,'2025-12');assert.equal(h.mounted[0].v.review.readModel.historical,true);
  assert.deepEqual(h.summaries,before);assert.equal(h.soldInvalidations.length,invalidations);assert.match(h.calls.at(-1).url,/month=2025-12$/);assert(h.calls.every(c=>c.options.method==='GET'));
  h.responses.push(monthReport());assert(h.api.selectMonth('2026-01'));await finishRead();assert.equal(h.summaries.at(-1)[0].metadata.month,'2026-01');
});
test('unavailable, wrong-month and malformed archive replies never repaint current cards or relabel old data',async()=>{
  for(const mutate of [d=>d.selectedMonth='2026-01',d=>d.review.metadata.month='2026-01',d=>d.review.financial={metadata:{month:'2026-01'}},d=>d.readModel.historical=false,d=>d.readModel.queueApplied=true,d=>d.reviewRevision='bad',d=>d.readModel.sourceCapturedAt='2027-01-01T00:00:00Z',d=>d.revision=9,d=>d.status=422]){
    const h=browser();h.api.setAccess(binding());h.responses.push(monthReport());await h.api.attach(new Node());const before=copy(h.summaries),value=archived();mutate(value);h.responses.push(value);h.api.selectMonth('2025-12');await finishRead();
    assert.deepEqual(h.summaries,before);assert.equal(h.mounted[0].v.review,undefined);assert(h.created.some(n=>n.textContent&&/ไม่ตรง|ยังไม่มี|เปลี่ยนระหว่างอ่าน/.test(n.textContent)));
  }
});
test('month switching protects drafts and rejects late previous-month responses',async()=>{
  const h=browser();h.api.setAccess(binding());h.responses.push(monthReport());await h.api.attach(new Node());
  const select=h.created.find(n=>n.id==='stock-review-month');h.mounted[0].v.dirty=true;select.value='2025-12';assert.equal(h.api.selectMonth(select.value),false);assert.equal(select.value,'2026-01');assert.equal(h.calls.length,1);assert(h.api.isDirty());
  h.mounted[0].v.dirty=false;let release;h.responses.push(new Promise(r=>release=r));h.api.selectMonth('2025-12');
  h.responses.push(monthReport());h.api.selectMonth('2026-01');await finishRead();release(archived());await finishRead();assert.equal(h.mounted[0].v.review.metadata.month,'2026-01');assert.equal(h.summaries.at(-1)[0].metadata.month,'2026-01');
});
test('pending current source can advertise an archive without fabricating current quantities',async()=>{
  const h=browser();h.api.setAccess({...binding(),currentMonthSold:null,currentAllocation:null});h.responses.push({...monthReport(),review:null,readModel:{kind:'current-month-order-review',status:'pending',sourceIsLive:false,queueApplied:false,warning:'Synthetic evidence missing'}});await h.api.attach(new Node());
  assert.equal(h.mounted.length,0);h.responses.push(archived());assert(h.api.selectMonth('2025-12'));await finishRead();assert.equal(h.mounted[0].review.metadata.month,'2025-12');assert(!h.summaries.some(([r])=>r));
});
test('explicit archive stays selected across Bangkok rollover without becoming current-month data',async()=>{
  const h=browser();h.api.setAccess(binding());h.responses.push(monthReport());await h.api.attach(new Node());h.responses.push(archived());h.api.selectMonth('2025-12');await finishRead();
  h.setClock('2026-01-31T17:00:00Z');assert(h.api.checkCurrentMonth());assert.equal(h.created.find(n=>n.id==='stock-review-month').value,'2025-12');assert.equal(h.mounted[0].v.review.metadata.month,'2025-12');assert.equal(h.soldInvalidations.length,1);
  h.setToken('');h.api.invalidate('logout');assert.equal(h.mounted[0].v.destroyed,true);assert.equal(h.created.find(n=>n.id==='stock-review-month').value,'2026-02');
});
