// Serializes local counter and list updates from different video tabs.
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg.kind === 'count' && sender.tab && Number.isSafeInteger(msg.count) && msg.count > 0) {
    queue = queue.catch(()=>{}).then(async()=>{
      const {total=0}=await chrome.storage.local.get('total');
      await chrome.storage.local.set({total:total+msg.count});
    });
  } else if (msg.kind === 'list' && /^[1-9]\d{0,18}$/.test(msg.uid) &&
             ['deny','allow','none'].includes(msg.rule)) {
    queue = queue.catch(()=>{}).then(async()=>{
      const {lists={}} = await chrome.storage.local.get('lists');
      if(msg.rule === 'none') delete lists[msg.uid];
      else lists[msg.uid]={name:String(msg.name||'').slice(0,60),rule:msg.rule};
      await chrome.storage.local.set({lists});
    });
  } else return;
  queue.then(()=>reply({ok:true}),()=>reply({ok:false}));
  return true;
});
