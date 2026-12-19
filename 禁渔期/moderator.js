// Modified by antidemosthenes to isolate review decisions and release completed sessions.
(() => {
  'use strict';
  const J=globalThis.JY, P=J.platform;
  const reviewURL=chrome.runtime.getURL('review.html');
  let active=null;
  function verifyPort(p) {
    const sender=p.sender;
    return p.name==='jy-review' && sender?.id===chrome.runtime.id &&
      sender.url?.split(/[?#]/)[0]===reviewURL && window===window.top;
  }
  // Only the extension review page may open a moderation session.
  chrome.runtime.onConnect.addListener(port=>{
    if(!verifyPort(port))return;
    const send=(kind,data={})=>{try{port.postMessage({kind,...data})}catch{}};
    if(active){send('busy');return}
    active=port;
    const video=J.video();
    let state='open',controller=new AbortController(),session=null,records=new Map(),ticket=null,closed=false;
    const cancel=()=>controller.abort();
    const watch=setInterval(()=>{
      if(J.video()!==video){cancel();ticket=null;send('expired');port.disconnect();finish()}
    },650);
    function finish(){
      clearInterval(watch);closed=true;ticket=null;cancel();records.clear();
      if(state!=='deleting'&&active===port)active=null;
    }
    port.onDisconnect.addListener(finish);
    const start=async()=>{
      if(!['open','ready','list','failed'].includes(state))return;
      if(!video||!port.sender.url.endsWith('/'+video)){send('expired');return}
      state='checking';ticket=null;controller=new AbortController();records.clear();
      session=await P.session(video,controller.signal);
      if(closed)return;
      state='ready';
      send('ready',{title:session.title,name:session.name,bvid:session.bvid});
    };
    async function scan(){
      if(!['ready','list'].includes(state))return;
      ticket=null;records.clear();state='scanning';controller=new AbortController();
      const signal=controller.signal;
      session=await P.recheck(session,signal);
      const result=await P.scan(session,signal,info=>send('progress',info));
      const {lists}=await J.settings();
      signal.throwIfAborted();
      const scores=J.analyze(result.rows,{lists,review:true});
      let items=[];
      for(let i=0;i<result.rows.length;i++){
        const r=result.rows[i],risk=scores[i],guard=P.protect(r,lists)||(risk.summon?'召唤评论':'');
        const group=risk.level==='high'&&!risk.bulk?'maybe':risk.level;
        if(!guard&&(group==='high'||group==='maybe'))records.set(r.rid,r);
        items.push({
          rid:r.rid,uid:r.uid,name:r.name,root:r.root,level:r.level,ctime:r.ctime,text:r.text,
          sign:r.sign,count:r.count,guard,why:risk.why,group
        });
        if(items.length===250){send('rows',{items});items=[]}
      }
      if(items.length)send('rows',{items});
      state='list';
      send('complete',{count:result.rows.length,gaps:result.gaps,reported:result.reported});
    }
    function prepare(ids){
      if(state!=='list'||!Array.isArray(ids)||!ids.length)return;
      const chosen=new Set(ids);
      if(chosen.size!==ids.length||!ids.every(key=>records.has(key))){send('invalid');return}
      state='waiting';
      ticket={token:crypto.randomUUID(),keys:[...chosen],until:Date.now()+180000};
      send('confirm',{...ticket});
    }
    async function run(token){
      if(state!=='waiting'||!ticket||token!==ticket.token)return;
      const {keys,until}=ticket;ticket=null;
      if(Date.now()>=until){state='list';send('invalid');return}
      state='deleting';controller=new AbortController();
      const signal=controller.signal;
      const stats={requested:keys.length,accepted:0,skipped:0,failed:0,unknown:0};
      let reason='';
      try{
        send('begin',{total:keys.length});
        for(const key of keys){
          if(signal.aborted||closed)break;
          const row=records.get(key);
          let result,note='',posting=false;
          if(!row)throw new Error('审核清单已变化，请重新扫描。');
          try {
            const why=await P.inspect(session,row,signal);
            signal.throwIfAborted();
            if(why){result='skipped';note=why}
            else{
              posting=true;
              note=await P.remove(session,row,signal)||'';
              result=note?'skipped':'accepted';
              if(!note&&!closed&&J.video()===video)J.drop?.(row.rid);
            }
          }catch(e){
            if(!posting&&signal.aborted)break;
            if(!posting&&[12006,-404].includes(e.code)){result='skipped';note='评论已不存在'}
            else{
              result=posting&&e.submitted&&(!e.code||e.code>=500&&e.code<600)?'unknown':'failed';
              note=e.message;reason='操作已停止。'+note;
            }
          }
          records.delete(key);
          stats[result]++;
          send('item',{rid:key,result,note});
          if(reason||signal.aborted||closed)break;
          if(key!==keys.at(-1))await P.pause(1450,signal);
        }
      }catch(e){if(!signal.aborted)reason=e.message}
      finally{
        state='list';
        if(closed&&active===port)active=null;
        const pending=keys.length-stats.accepted-stats.skipped-stats.failed-stats.unknown;
        const summary={...stats,pending,when:Date.now(),bvid:session.bvid};
        send('finished',{summary,reason:reason||(signal.aborted?'已停止后续操作。':'')});
        chrome.storage.local.set({lastRun:summary}).catch(()=>{});
      }
    }
    function failed(e){
      if(closed)return;
      if(controller.signal.aborted&&state==='scanning'){state='ready';send('stopped');return}
      state='failed';records.clear();ticket=null;
      send('error',{message:e.message||'无法连接 B 站，请稍后重试。'});
    }
    port.onMessage.addListener(m=>{
      if(closed||!m||J.video()!==video)return;
      if(m.kind==='open')start().catch(failed);
      if(m.kind==='scan')scan().catch(failed);
      if(m.kind==='prepare')prepare(m.ids);
      if(m.kind==='cancel'&&state==='waiting'){ticket=null;state='list'}
      if(m.kind==='authorize'&&m.confirmed===true)run(m.token).catch(failed);
      if(m.kind==='stop'&&['scanning','deleting'].includes(state))cancel();
    });
  });
})();
