import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createSales04Native} from '../stock_sales04_native.js';
const tick=()=>new Promise(r=>setImmediate(r)),month='2030-12',at=Date.parse('2030-12-07T10:00Z');
const meta={fromCache:false,hasPendingWrites:false},query=(docs=[],metadata=meta)=>({metadata,docs:docs.map(d=>({id:d.id,data:()=>d}))});
const single=(data,metadata=meta)=>({metadata,exists:()=>data!==null,data:()=>data});
const denied=()=>Object.assign(Error('sensitive internal diagnostic'),{code:'permission-denied'});
function harness(opts={}){
  const watch=[],timers=new Map(),states=[],inputs=[],apps=[],deletes=[],env=new EventTarget(),doc=new EventTarget(),abort=new AbortController();
  let clock=at,role='sales',auth,current=true,nextTimer=0,rawPromise,loginCount=0;
  Object.assign(doc,{visibilityState:'visible'});Object.assign(env,{document:doc,navigator:{onLine:true},setTimeout(fn,ms){timers.set(++nextTimer,{fn,ms});return nextTimer;},clearTimeout(n){timers.delete(n);}});
  const uid='synthetic-person',user={uid,getIdTokenResult:async()=>({expirationTime:new Date(clock+3600000).toISOString()})};
  const sdk={
   initializeApp(conf,id){assert.equal(conf.projectId,'aaf-sales');apps.push(id);return {id};},deleteApp(app){deletes.push(app.id);},
   inMemoryPersistence:'in-memory',memoryLocalCache:()=>({only:'memory'}),initializeFirestore(app,config){assert.deepEqual(config,{localCache:{only:'memory'}});return {};},
   initializeAuth(app,{persistence}){assert.equal(persistence,'in-memory');auth={currentUser:null};return auth;},
   async signInWithEmailAndPassword(instance,email,pw){loginCount++;assert.equal(auth,instance);assert.equal(email,'test@example.test');assert.equal(pw,'ephemeral');if(opts.loginError)throw opts.loginError;if(opts.loginPause)await opts.loginPause;auth.currentUser=user;return {user};},
   async getDocFromServer(ref){assert.equal(ref,'users/synthetic-person');return single({role,active:true},opts.profileMeta||meta);},
   onAuthStateChanged(a,fn){const w={ref:'auth',fn,off:false};watch.push(w);return ()=>w.off=true;},
   doc:(_db,c,id)=>c+'/'+id,collection:(_db,c)=>c,where:(f,op,v)=>[f,op,v].join('|'),query:(c,where)=>c+'/'+where,
   onSnapshot(ref,options,fn,error){assert.deepEqual(options,{includeMetadataChanges:true});const w={ref,fn,error,off:false};watch.push(w);return ()=>w.off=true;}
  };
  const open=createSales04Native({env,now:()=>clock,libraries:async()=>sdk});
  const params={email:'test@example.test',password:'ephemeral',month,isCurrent:()=>current,signal:abort.signal,
    getParents:rows=>rows.filter(x=>x.parent).map(x=>x.id),readMonthlyTotals:input=>{inputs.push(input);
      const group={sheets:4,strips:0,equivalent25:4,orders:1,customers:1,originalItems:1};
      return rawPromise||{month,capturedAt:input.capturedAt,state:'ready',unknownRaw:'MUST_NOT_ESCAPE',groups:{confirmed:{...group,rawCustomer:'MUST_NOT_ESCAPE'},negotiation:{...group,sheets:0}}};},onState:s=>states.push(s)};
  const call=()=>open(params),find=ref=>watch.findLast(w=>w.ref===ref&&!w.off),send=(ref,s)=>find(ref).fn(s),
    deals='deals/month|==|'+month,forecasts='forecastLines/month|==|'+month,settings='settings/general';
  const base=(rows=[])=>{send(settings,single({usdRate:33}));send(forecasts,query([]));send(deals,query(rows));};
  return {call,base,send,env,doc,deals,forecasts,settings,states,apps,deletes,watch,find,inputs,timers,abort,params,
   get logins(){return loginCount;},role:r=>role=r,advance:n=>clock+=n,current:v=>current=v,hold:v=>rawPromise=v};
}
test('month target needs fresh proof independently of the live month sales',async()=>{
 const h=harness(),ctl=await h.call(),ref='targets/month|==|'+month;
 h.base();await tick();
 assert.equal(h.inputs.at(-1).targetVerified,false);
 const target={id:'t',month,companySheets:321};
 h.send(ref,query([target]));await tick();
 assert.equal(h.inputs.at(-1).targetVerified,true);
 assert.equal(h.inputs.at(-1).targets[0].companySheets,321);
 for(const key of ['fromCache','hasPendingWrites']){
   h.send(ref,query([target],{...meta,[key]:true}));await tick();
   assert.equal(h.inputs.at(-1).targetVerified,false);
   assert.equal(h.inputs.at(-1).targets,null);
   h.send(ref,query([target]));await tick();
 }
 h.find(ref).error(denied());await tick();
 assert.equal(h.inputs.at(-1).targetVerified,false);
 assert.equal(h.inputs.at(-1).targets,null);
 assert.equal(h.states.at(-1).status,'live');
 ctl.close();assert.ok(h.watch.every(w=>w.off));
});
test('fresh explicit isolated login + complete unfiltered month and both SC lanes precede the first total',async()=>{
 const h=harness(),ctl=await h.call();h.base([{id:'SC-1',parent:true}]);await tick();
 assert.equal(h.inputs.length,0);
 h.send('deals/fromScId|==|SC-1',query([{id:'PI-1',quantity:2}]));await tick();assert.equal(h.inputs.length,0);
 h.send('deals/fromScIds|array-contains|SC-1',query([{id:'PI-1',quantity:3}]));await tick();
 assert.deepEqual(h.inputs[0].scChildren['SC-1'].map(x=>x.quantity),[2,3],'canonical calculator, not listener last-write-wins, detects overlapping conflicting copies');
 assert.equal(h.inputs[0].serverVerified,true);assert.equal(h.inputs[0].capturedAt,new Date(at).toISOString());
 assert.equal(h.states.at(-1).totals.groups.confirmed.sheets,4);
 assert.doesNotMatch(JSON.stringify(h.states),/SC-1|PI-1|quantity|ephemeral|test@example|MUST_NOT_ESCAPE/);
 ctl.close();assert.equal(h.watch.every(w=>w.off),true);assert.deepEqual(h.deletes,h.apps);assert.equal(h.timers.size,0);
});
test('denied independent query is not retried with salesperson filter and late results cannot escape',async()=>{
 const h=harness();await h.call();h.base();await tick();const late=h.find(h.deals).fn;
 h.find(h.forecasts).error(denied());late(query([{id:'sensitive',parent:true}]));await tick();
 assert.equal(h.states.at(-1).status,'error');assert.equal(h.states.at(-1).reason,'denied');
 assert.ok(!h.watch.some(x=>x.ref.includes('ownerUid')));assert.doesNotMatch(JSON.stringify(h.states),/sensitive/);assert.deepEqual(h.deletes,h.apps);
});
test('unverified profile, insufficient role or bad source login never launch or silently restore month listeners',async()=>{
 for(const [opts,role]of [[{profileMeta:{...meta,fromCache:true}},'director'],[{},'other'],[{loginError:Object.assign(Error('internal token text'),{code:'auth/invalid-credential'})},'sales']]){
  const h=harness(opts);h.role(role);await h.call();assert.equal(h.states.at(-1).status,'error');assert.ok(!h.find(h.deals));
  assert.equal(h.logins,1);assert.deepEqual(h.deletes,h.apps);assert.doesNotMatch(JSON.stringify(h.states),/token|ephemeral|test@example/);
 }
});
test('cache or pending writes invalidate earlier proof; removed/re-added SC rejects queued old callback',async()=>{
 const h=harness();await h.call();h.base([{id:'SC',parent:true}]);const old=h.find('deals/fromScId|==|SC');
 h.send(h.deals,query([]));h.send(h.deals,query([{id:'SC',parent:true}]));h.send('deals/fromScIds|array-contains|SC',query([]));
 const count=h.inputs.length;old.fn(query([{id:'old'}]));assert.equal(h.inputs.length,count);
 h.send('deals/fromScId|==|SC',query([]));await tick();assert.equal(h.states.at(-1).status,'live');
 h.send(h.deals,query([],{...meta,hasPendingWrites:true}));assert.equal(h.states.at(-1).status,'pending');
 h.send(h.deals,query([]));await tick();assert.equal(h.states.at(-1).status,'live');
 h.send('users/synthetic-person',single({active:true,role:'sales'},{...meta,fromCache:true}));assert.equal(h.states.at(-1).status,'pending');
 h.send('users/synthetic-person',single({active:false,role:'sales'}));assert.equal(h.states.at(-1).reason,'denied');
});
test('offline and hidden clear proof; visible and online require fresh verified month data, expired timer cannot replay it',async()=>{
 const h=harness(),ctl=await h.call();h.base();await tick();const late=h.find(h.deals).fn;
 h.env.navigator.onLine=false;h.env.dispatchEvent(new Event('offline'));assert.equal(h.states.at(-1).reason,'offline');
 late(query([]));assert.equal(h.states.at(-1).status,'pending');assert.equal(h.find(h.deals),undefined);
 h.env.navigator.onLine=true;h.env.dispatchEvent(new Event('online'));await tick();assert.equal(h.states.at(-1).status,'pending');h.base();await tick();
 h.doc.visibilityState='hidden';h.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(h.states.at(-1).reason,'hidden');
 h.doc.visibilityState='visible';h.doc.dispatchEvent(new Event('visibilitychange'));await tick();h.base();await tick();
 h.advance(3600001);h.send(h.deals,query([]));await tick();assert.equal(h.states.at(-1).status,'pending');
 assert.equal(h.logins,1);ctl.close();
});
test('pending calculator and not-yet-completed sign-in safely die on logout/abort',async()=>{
 let release;const hold=new Promise(r=>release=r),h=harness({loginPause:hold}),starting=h.call();
 await tick();h.abort.abort();release();await starting;assert.equal(h.watch.length,0);assert.deepEqual(h.deletes,h.apps);
 const m=harness();await m.call();let resolve;m.hold(new Promise(r=>resolve=r));m.base();
 m.current(false);resolve({state:'ready',groups:{}});await tick();assert.ok(!m.states.some(x=>x.status==='live'));assert.deepEqual(m.deletes,m.apps);
});
test('no storage, source writer or cross-context session transport in scoped subscriber',()=>{
 const source=fs.readFileSync(new URL('../stock_sales04_native.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/localStorage|sessionStorage|indexedDB|postMessage|getApps\(|browserLocalPersistence|persistentLocalCache|runTransaction|updateDoc\(|setDoc\(|addDoc\(|deleteDoc\(|writeBatch\(/);
});
