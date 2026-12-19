// Modified by antidemosthenes for batch blocking, undo and account imports.
// Serializes local counter and list updates from different video tabs.
let queue = Promise.resolve();
const validUid=uid=>typeof uid==='string'&&/^[1-9]\d{0,18}$/.test(uid);
const account=(name,rule)=>({name:String(name||'').slice(0,60),rule});

async function importLists(text){
  let data;
  try{data=JSON.parse(text)}catch{return {ok:false,invalid:true}}
  const incoming=data?.lists??data;
  if(!incoming||typeof incoming!=='object'||Array.isArray(incoming))return {ok:false,invalid:true};
  const {lists={}}=await chrome.storage.local.get('lists');
  let count=0,skipped=0;
  for(const uid of Object.keys(incoming)){
    const item=incoming[uid];
    if(!validUid(uid)||typeof item?.name!=='string'||item.name.length>60||
       !['allow','deny'].includes(item.rule))return {ok:false,invalid:true};
    if(Object.hasOwn(lists,uid)){skipped++;continue}
    lists[uid]=account(item.name,item.rule);
    count++;
  }
  if(count)await chrome.storage.local.set({lists});
  return {count,skipped};
}

async function updateBatch(msg){
  const {lists={}}=await chrome.storage.local.get('lists');
  let count=0;
  if(msg.kind==='blockBatch'){
    const batch=crypto.randomUUID();
    for(const row of msg.accounts){
      if(!validUid(row?.uid)||row.pin||row.owner||lists[row.uid])continue;
      lists[row.uid]={...account(row.name,'deny'),batch};
      count++;
    }
    if(count)await chrome.storage.local.set({lists});
    return {count,batch:count?batch:null};
  }
  // A later manual change replaces the entry and removes its batch marker.
  for(const [uid,entry] of Object.entries(lists)){
    if(entry.rule!=='deny'||entry.batch!==msg.batch)continue;
    delete lists[uid];
    count++;
  }
  if(count)await chrome.storage.local.set({lists});
  return {count};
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
        const next=account(msg.name,msg.rule);
        if(previous&&!previous.batch&&previous.rule===next.rule&&previous.name===next.name)return;
        lists[msg.uid]=next;
      }
      await chrome.storage.local.set({lists});
    });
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
