// Modified by antidemosthenes for batch blocking, undo, backups and avatar lookups.
let queue = Promise.resolve();
const validUid=uid=>typeof uid==='string'&&/^[1-9]\d{0,18}$/.test(uid);
const validAvatar=id=>typeof id==='string'&&/^[a-f0-9]{24,64}$/.test(id);
function account(name,rule,avatarId){
  const entry={name:String(name||'').slice(0,60),rule};
  if(rule==='deny'&&validAvatar(avatarId))entry.avatarId=avatarId;
  return entry;
}
const missingAvatar=entry=>entry?.rule==='deny'&&!validAvatar(entry.avatarId);
const pending=new Set();
let filling, nextRequest=0;

async function lookupAvatar(uid){
  const response=await fetch('https://api.bilibili.com/x/web-interface/card?mid='+uid,{
    credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)
  });
  if(!response.ok)throw Error('Profile request failed');
  const result=await response.json();
  if(result.code===-404)return;
  if(result.code!==0)throw Error('Profile lookup unavailable');
  const card=result.data?.card;
  if(String(card?.mid)!==uid)return;
  return String(card.face||'').match(/\/bfs\/face\/([a-f0-9]{24,64})\./i)?.[1].toLowerCase();
}

// Merge each batch into the latest list so a slow response cannot undo a user edit.
async function saveAvatars(found){
  const {lists={}}=await chrome.storage.local.get('lists');
  let changed=false;
  for(const [uid,id] of found){
    if(id&&missingAvatar(lists[uid])){
      lists[uid].avatarId=id;
      changed=true;
    }
  }
  if(changed)await chrome.storage.local.set({lists});
}

async function fillPending(){
  try{
    while(pending.size){
      const found=new Map(),start=Date.now();
      let failed=false;
      for(const uid of pending){
        const wait=nextRequest-Date.now();
        if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
        if(!pending.has(uid))continue;
        nextRequest=Date.now()+1000;
        try{found.set(uid,await lookupAvatar(uid))}
        catch{failed=true;break}
        if(found.size>=10||Date.now()-start>=12000)break;
      }
      if(found.size){
        queue=queue.catch(()=>{}).then(()=>saveAvatars(found));
        await queue;
        for(const uid of found.keys())pending.delete(uid);
      }
      if(failed)return false;
    }
    return true;
  }catch{return false}
  finally{pending.clear();filling=null}
}
function fillAvatars(ids){
  for(const uid of ids)if(validUid(uid))pending.add(uid);
  if(pending.size&&!filling)filling=fillPending();
  return filling||Promise.resolve(true);
}

function fillMissing(lists){
  for(const uid of pending)if(!missingAvatar(lists[uid]))pending.delete(uid);
  return fillAvatars(Object.keys(lists).filter(uid=>missingAvatar(lists[uid])));
}

async function importLists(text){
  let data;
  try{data=JSON.parse(text)}catch{return {ok:false,invalid:true}}
  const incoming=data?.lists??data;
  if(!incoming||typeof incoming!=='object'||Array.isArray(incoming))return {ok:false,invalid:true};
  const {lists={}}=await chrome.storage.local.get('lists');
  let count=0,skipped=0,updated=0;
  for(const uid of Object.keys(incoming)){
    const item=incoming[uid];
    if(!validUid(uid)||typeof item?.name!=='string'||item.name.length>60||
       !['allow','deny'].includes(item.rule)||item.avatarId!==undefined&&!validAvatar(item.avatarId))return {ok:false,invalid:true};
    if(Object.hasOwn(lists,uid)){
      if(missingAvatar(lists[uid])&&item.rule==='deny'&&item.avatarId){
        lists[uid].avatarId=item.avatarId;
        updated++;
      }else skipped++;
      continue;
    }
    lists[uid]=account(item.name,item.rule,item.avatarId);
    count++;
  }
  if(count||updated)await chrome.storage.local.set({lists});
  fillMissing(lists);
  return {count,skipped,updated};
}

async function updateBatch(msg){
  const {lists={}}=await chrome.storage.local.get('lists');
  let count=0;
  if(msg.kind==='blockBatch'){
    const batch=crypto.randomUUID();
    const missing=[];
    for(const row of msg.accounts){
      if(!validUid(row?.uid)||row.pin||row.owner||lists[row.uid])continue;
      lists[row.uid]={...account(row.name,'deny',row.avatarId),batch};
      if(!lists[row.uid].avatarId)missing.push(row.uid);
      count++;
    }
    if(count)await chrome.storage.local.set({lists});
    fillAvatars(missing);
    return {count,batch:count?batch:null};
  }
  // A later manual change replaces the entry and removes its batch marker.
  const removed=[];
  for(const [uid,entry] of Object.entries(lists)){
    if(entry.rule!=='deny'||entry.batch!==msg.batch)continue;
    delete lists[uid];
    removed.push(uid);
  }
  if(removed.length)await chrome.storage.local.set({lists});
  for(const uid of removed)pending.delete(uid);
  return {count:removed.length};
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !msg) return;
  if (msg.kind === 'count' && sender.tab && Number.isSafeInteger(msg.count) && msg.count > 0) {
    queue = queue.catch(()=>{}).then(async()=>{
      const {total=0}=await chrome.storage.local.get('total');
      await chrome.storage.local.set({total:total+msg.count});
    });
  } else if (msg.kind === 'list' && validUid(msg.uid) &&
             ['deny','allow','none'].includes(msg.rule)) {
    queue = queue.catch(()=>{}).then(async()=>{
      const {lists={}} = await chrome.storage.local.get('lists');
      const previous=lists[msg.uid];
      if(msg.rule==='none'){
        if(!previous)return;
        delete lists[msg.uid];
      }else{
        const next=account(msg.name,msg.rule,validAvatar(msg.avatarId)?msg.avatarId:previous?.avatarId);
        if(previous&&!previous.batch&&previous.rule===next.rule&&previous.name===next.name&&previous.avatarId===next.avatarId)return;
        lists[msg.uid]=next;
      }
      await chrome.storage.local.set({lists});
      if(missingAvatar(lists[msg.uid]))fillAvatars([msg.uid]);
      else pending.delete(msg.uid);
    });
  } else if (msg.kind==='loadAvatars' && sender.url===chrome.runtime.getURL('popup.html')) {
    queue=queue.catch(()=>{}).then(async()=>{
      const {lists={}}=await chrome.storage.local.get('lists');
      fillMissing(lists).then(ok=>reply({ok}));
    });
    queue.catch(()=>reply({ok:false}));
    return true;
  } else if (msg.kind==='importLists' && sender.url===chrome.runtime.getURL('popup.html') &&
             typeof msg.text==='string') {
    queue=queue.catch(()=>{}).then(()=>importLists(msg.text));
  } else if (sender.tab && ((msg.kind==='blockBatch'&&Array.isArray(msg.accounts))||
             (msg.kind==='undoBatch'&&typeof msg.batch==='string'&&msg.batch.length===36))) {
    queue=queue.catch(()=>{}).then(()=>updateBatch(msg));
  } else return;
  queue.then(result=>reply({ok:true,...result}),()=>reply({ok:false}));
  return true;
});
