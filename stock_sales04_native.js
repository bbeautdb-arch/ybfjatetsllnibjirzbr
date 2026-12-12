/* Explicit Sales04 source login. This module has no portal credentials,
   Firestore writers, document persistence, outer frame access or shared app. */
const salesConfig=Object.freeze({apiKey:'AIzaSyBzyPdBmcJJcRuvc4em7KaPZtAEs1E2eMs',authDomain:'aaf-sales.firebaseapp.com',projectId:'aaf-sales',appId:'1:643246337626:web:5d73c7c2b2936cbde4f263'});
const loadSDK=async()=>Object.assign({},...await Promise.all([
  import('https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js'),
  import('https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js'),
  import('https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js')]));
const msgs={
  login:'กรุณาเข้าสู่หน้า 09 ด้วยบัญชีฝ่ายขายของคุณ',
  denied:'บัญชีฝ่ายขายนี้ยังอ่านข้อมูลทั้งบริษัทไม่ได้ หรือสิทธิ์หมดอายุ',
  credential:'เข้าสู่ระบบฝ่ายขายไม่ได้ กรุณาตรวจบัญชีและรหัสผ่าน',
  pending:'กำลังยืนยันข้อมูลทั้งเดือนกับหน้า 09',
  stale:'ยังไม่ได้ข้อมูลยืนยันจากเซิร์ฟเวอร์ครบทุกชุด',
  offline:'เครือข่ายขาดการเชื่อมต่อ · ยังไม่แสดงเป็นยอดปัจจุบัน',
  hidden:'พักการอ่านหน้า 09 · จะตรวจใหม่เมื่อกลับมายังหน้านี้',
  unavailable:'ยังอ่านยอดจากหน้า 09 ไม่สำเร็จ กรุณาเชื่อมใหม่'};
const permissionCodes=new Set(['permission-denied','unauthenticated','auth/user-not-found','auth/user-disabled','auth/invalid-user-token','auth/user-token-expired']);
const reason=e=>permissionCodes.has(e?.code)?'denied':['auth/invalid-credential','auth/invalid-email','auth/wrong-password'].includes(e?.code)?'credential':'unavailable';
const denied=()=>Object.assign(new Error(msgs.denied),{code:'permission-denied'});
const server=s=>s?.metadata?.fromCache===false&&s?.metadata?.hasPendingWrites===false;
const allowed=p=>p&&['director','sales','sales_doc','factory','accounting'].includes(p.role)&&
  (p.active===undefined||p.active===true)&&(p.disabled===undefined||p.disabled===false);
function publicTotals(result,month,capturedAt){
 if(!['ready','partial'].includes(result?.state)||result.month!==month||result.capturedAt!==capturedAt)return null;
 const groups={};
 for(const name of ['confirmed','negotiation']){
  const group=result.groups?.[name],out={};
  for(const key of ['sheets','strips','equivalent25','orders','customers','originalItems']){
    const n=group?.[key];
    if(n===null ? result.state==='ready' : !(typeof n==='number'&&Number.isFinite(n)&&n>=0))return null;
    out[key]=n;
  }
  groups[name]=out;
 }
 return {state:result.state,month,capturedAt,reason:result.state==='ready'?null:'known_rows_only',groups};
}
let instanceId=0;
// Dependency injection is solely for isolated synthetic tests; the production
// entry uses the same pinned SDK/config as the existing Page09 connector.
export function createSales04Native({libraries=loadSDK,env=globalThis,now=Date.now}={}){
 return async function openSales04Native({email,password,month,readMonthlyTotals,getParents,onState,isCurrent,signal}={}){
  if(typeof isCurrent!=='function'||typeof onState!=='function'||typeof getParents!=='function'||typeof readMonthlyTotals!=='function'||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||typeof email!=='string'||!email.trim()||typeof password!=='string'||!password)
    throw new Error(msgs.login);
  let sdk,app,auth,db,user,closed=false,epoch=0,sequence=0,expires=0,profileOK=false,deadline=null,renew=null,handlers=[],sourceStops=[],children=new Map(),lanes={};
  const current=()=>!closed&&!signal?.aborted&&isCurrent()===true;
  const visible=()=>env.document?.visibilityState!=='hidden', online=()=>env.navigator?.onLine!==false;
  const signalState=(status,why,extra={})=>{if(current())onState({status,reason:why,message:msgs[why]||'',...extra});};
  function clearCycle(){
    ++epoch;++sequence;expires=0;profileOK=false;lanes={};
    for(const stop of sourceStops.splice(0))stop();
    for(const lane of children.values())for(const stop of lane.stops)stop();
    children.clear();env.clearTimeout(deadline);env.clearTimeout(renew);deadline=renew=null;
  }
  function close(){
    if(closed)return;closed=true;password='';email='';clearCycle();for(const stop of handlers.splice(0))stop();
    // Delete only our uniquely named in-memory app, not the native Sales app or any portal session.
    if(app)try{Promise.resolve(sdk.deleteApp(app)).catch(()=>{});}catch{}
    user=null;auth=null;db=null;app=null;
  }
  let paused=false;
  const controller=Object.freeze({close,refresh:()=>restart(),
    pause(){if(!closed){paused=true;clearCycle();}},
    recheck(){if(!closed&&paused){paused=false;void restart();}}
  });
  function stopError(e){signalState('error',reason(e));close();}
  function guard(g){
    if(!current()){close();return false;}
    return g===epoch&&visible()&&online()&&!!user&&auth?.currentUser?.uid===user.uid;
  }
  function pending(why='pending'){
    ++sequence;signalState('pending',why);
    if(!deadline)deadline=env.setTimeout(()=>{deadline=null;if(current())signalState('pending','stale');else close();},45000);
  }
  function listen(g,ref,cb,stops,match=()=>true){
    const unsub=sdk.onSnapshot(ref,{includeMetadataChanges:true},s=>{
      if(guard(g)&&match())try{cb(s);}catch(e){stopError(e);}
    },e=>{if(guard(g)&&match())stopError(e);});
    if(guard(g)&&match())stops.push(unsub);else unsub();
  }
  // Hold only SDK snapshot references in this in-memory session. Decode on
  // demand for the canonical pure projection; never persist, emit or log its
  // input. Preserve duplicate query copies so conflicting SC proof is visible.
  const rows=s=>s.docs.map(doc=>({...doc.data(),id:doc.id}));
  function commit(g){
    if(!guard(g))return;
    if(now()>=expires){void restart();return;}
    if(!profileOK||!server(lanes.deals)||!server(lanes.forecastLines)||!server(lanes.settings)){pending();return;}
    const scChildren=Object.create(null);
    for(const [id,lane]of children){
      if(!server(lane.single)||!server(lane.multi)){pending();return;}
      scChildren[id]=rows(lane.single).concat(rows(lane.multi));
    }
    env.clearTimeout(deadline);deadline=null;
    const stamp=++sequence,capturedAt=new Date(now()).toISOString();
    const input={month,deals:rows(lanes.deals),forecastLines:rows(lanes.forecastLines),scChildren,
      targets:server(lanes.targets)?rows(lanes.targets):null,targetVerified:server(lanes.targets),
      settings:lanes.settings.exists()?lanes.settings.data():{},capturedAt,serverVerified:true};
    const computed=readMonthlyTotals(input);
    if(typeof computed?.then==='function')signalState('pending','pending');
    Promise.resolve(computed).then(result=>{
      if(!guard(g)||stamp!==sequence)return;
      if(now()>=expires){void restart();return;}
      const totals=publicTotals(result,month,capturedAt);
      if(!totals){signalState('pending','stale');return;}
      signalState('live','verified',{totals});
    }).catch(e=>{if(guard(g)&&stamp===sequence)stopError(e);});
  }
  function syncChildren(g){
    if(!server(lanes.deals))return; // never generate new source reads from cache
    const parentIds=getParents(rows(lanes.deals));
    if(!Array.isArray(parentIds)||parentIds.some(id=>typeof id!=='string'||!id))throw new Error('source');
    const wanted=new Set(parentIds);
    for(const [id,lane]of children)if(!wanted.has(id)){children.delete(id);for(const stop of lane.stops)stop();}
    for(const id of wanted)if(!children.has(id)){
      const lane={stops:[]};children.set(id,lane);
      for(const [name,field,op]of [['single','fromScId','=='],['multi','fromScIds','array-contains']])
        listen(g,sdk.query(sdk.collection(db,'deals'),sdk.where(field,op,id)),s=>{lane[name]=s;commit(g);},lane.stops,()=>children.get(id)===lane);
    }
  }
  async function restart(){
    clearCycle();const g=epoch;
    if(!current()){close();return;}
    if(paused)return;
    if(!online()||!visible()){signalState('pending',online()?'hidden':'offline');return;}
    if(!user)return;
    pending();
    try{
      const token=await user.getIdTokenResult(true);if(!guard(g))return;
      expires=Date.parse(token.expirationTime);if(!Number.isFinite(expires)||expires-now()<10000)throw denied();
      const ref=sdk.doc(db,'users',user.uid),profile=await sdk.getDocFromServer(ref);if(!guard(g))return;
      if(!server(profile)||!profile.exists()||!allowed(profile.data()))throw denied();
      profileOK=true;
      listen(g,ref,s=>{if(!server(s)){profileOK=false;pending();return;}if(!s.exists()||!allowed(s.data()))throw denied();profileOK=true;commit(g);},sourceStops);
      // Rules check each query AS A WHOLE. Never retry with an owner filter,
      // a limit, or partial child results and call that the company's total.
      for(const c of ['deals','forecastLines'])
        listen(g,sdk.query(sdk.collection(db,c),sdk.where('month','==',month)),s=>{lanes[c]=s;if(c==='deals')syncChildren(g);commit(g);},sourceStops);
      listen(g,sdk.doc(db,'settings','general'),s=>{lanes.settings=s;commit(g);},sourceStops);
      // Optional, independently authorized. A missing permission is not
      // proof of an empty targets collection or a company-default target.
      const targetQuery=sdk.query(sdk.collection(db,'targets'),sdk.where('month','==',month));
      const targetChange=s=>{if(guard(g)){lanes.targets=server(s)?s:null;commit(g);}};
      sourceStops.push(sdk.onSnapshot(targetQuery,{includeMetadataChanges:true},targetChange,()=>targetChange(null)));
      if(guard(g))renew=env.setTimeout(()=>void restart(),Math.min(180000,Math.max(1000,expires-now()-5000)));
    }catch(e){if(current()&&g===epoch)stopError(e);}
  }
  function watch(target,type,fn){target?.addEventListener?.(type,fn);handlers.push(()=>target?.removeEventListener?.(type,fn));}
  watch(signal,'abort',close);watch(env,'pagehide',close);
  try{
    if(!current()){close();return controller;}
    sdk=await libraries();if(!current()){close();return controller;}
    app=sdk.initializeApp(salesConfig,'aaf-sales04-readonly-'+(++instanceId)+'-'+now());
    auth=sdk.initializeAuth(app,{persistence:sdk.inMemoryPersistence});
    db=sdk.initializeFirestore(app,{localCache:sdk.memoryLocalCache()});
    if(!current()){close();return controller;}
    if(!online()||!visible()){signalState('pending',online()?'hidden':'offline');close();return controller;}
    const signingIn=sdk.signInWithEmailAndPassword(auth,email.trim(),password);password='';email='';
    const login=await signingIn;if(!current()){close();return controller;}
    user=login?.user;if(!user?.uid||auth.currentUser?.uid!==user.uid)throw denied();
    handlers.push(sdk.onAuthStateChanged(auth,identity=>{if(current()&&(!user||identity?.uid!==user.uid))stopError(denied());}));
    watch(env,'offline',()=>void restart());watch(env,'online',()=>void restart());
    watch(env.document,'visibilitychange',()=>void restart());
    await restart();return controller;
  }catch(e){if(current())stopError(e);else close();return controller;}
  finally{password='';email='';}
 };
}
export const openSales04Native=createSales04Native();
