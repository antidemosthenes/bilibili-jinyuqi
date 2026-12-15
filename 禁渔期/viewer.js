(() => {
  'use strict';
  const J=globalThis.JY;
  let options,video=J.video(),bar,drawer,summary,entries=[],hidden=0,showing=false,override=new Set();
  let counted=new Set(),removed=new Set(),timer,pendingPass=0,observed=new WeakSet(),runs=0,dirty=true,lastBody;
  const make=(tag,cls,text)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!==undefined)el.textContent=text;
    return el;
  };
  const action=(label,click,cls='')=>{
    const a=make('button',cls,label);a.type='button';a.addEventListener('click',e=>{
      e.stopPropagation();if(e.isTrusted)click(e);
    });return a;
  };
  const style=(root,css)=>{const el=make('style');el.textContent=css;root.append(el)};
  function watch(node){
    if(node&&!observed.has(node)){
      observer.observe(node,{childList:true,subtree:true,characterData:true});
      observed.add(node);
    }
    return node;
  }
  const observer=new MutationObserver(changes=>{
    if(changes.some(m=>!m.target.closest?.('[data-jy-ui]')&&
      !(m.type==='childList'&&[...m.addedNodes,...m.removedNodes].every(n=>n.nodeType===1&&n.hasAttribute('data-jy-ui')))))schedule();
  });
  function hint(el){
    let meta={};
    const listen=e=>{try{if(typeof e.detail==='string'&&e.detail.length<30000)meta=JSON.parse(e.detail)||{}}catch{}};
    el.addEventListener('jy:hint',listen,{once:true});
    el.dispatchEvent(new CustomEvent('jy:profile',{composed:true,bubbles:true}));
    el.removeEventListener('jy:hint',listen);
    return meta;
  }
  function getRow(el,root,thread){
    const body=watch(el?.shadowRoot);
    if(!body)return;
    const user=watch(body.querySelector('bili-comment-user-info')?.shadowRoot);
    const a=user?.querySelector('#user-name a')||body.querySelector('a#user-avatar');
    const uid=J.numberId(a?.getAttribute('href')?.match(/space\.bilibili\.com\/(\d+)/)?.[1]);
    const rich=watch(body.querySelector('bili-rich-text')?.shadowRoot);
    const visible=rich?.querySelector('#contents')?.textContent?.trim()||'';
    const name=user?.querySelector('#user-name')?.textContent?.trim();
    const meta=hint(el);
    if(!uid||!name){el.removeAttribute('data-jy-hide');return}
    const valid=meta.uid===uid;
    const rid=valid&&J.numberId(meta.rid)||'';
    const text=valid&&meta.text||visible;
    const key=rid||[uid,root,text,body.querySelector('bili-comment-action-buttons-renderer')?.shadowRoot?.querySelector('#pubdate')?.textContent].join('|');
    const badge=user?.querySelector('#user-level img')?.getAttribute('src')||'';
    const level=badge.includes('level_h.')?6:Number(badge.match(/level_(\d+)/)?.[1]??(valid&&Number.isInteger(meta.level)?meta.level:-1));
    const row={el,body,thread,key,rid,root,name,uid,level:level>=0?level:null,text,avatar:valid?meta.avatar:'',
      ctime:valid&&typeof meta.time==='string'&&/^\d{1,10}$/.test(meta.time)?Number(meta.time):null,
      sign:valid?meta.sign:'',pin:!!body.querySelector('#top'),owner:!!user?.querySelector('#user-up')||!!(valid&&meta.owner)};
    return row;
  }
  const theme=`
    :host{color-scheme:light dark;--jy-paper:var(--bg1,light-dark(#fff,#1b1c21));
      --jy-ink:var(--text1,light-dark(#191c25,#f5f6fb));
      --jy-dim:color-mix(in srgb,var(--jy-ink) 65%,var(--jy-paper));
      --jy-line:color-mix(in srgb,var(--jy-ink) 10%,var(--jy-paper));
      --jy-fill:color-mix(in srgb,var(--jy-ink) 5%,var(--jy-paper));
      --jy-blue:color-mix(in srgb,#365af4 69%,var(--jy-ink));
      --jy-tint:color-mix(in srgb,#365af4 10%,var(--jy-paper));
      --jy-font:"Segoe UI","PingFang SC","Microsoft YaHei UI",sans-serif}
    :host-context([data-theme=dark]),:host-context(.dark){color-scheme:dark}
    :host-context([data-theme=light]){color-scheme:light}
    :host([hidden]){display:none!important}
    *{box-sizing:border-box}
    button{background:none;color:var(--jy-dim);cursor:pointer;border-radius:6px;
      display:inline-flex;align-items:center;justify-content:center;gap:5px;
      font:500 12px/18px var(--jy-font);border:0;padding:6px 9px}
    button:hover{background:var(--jy-fill);color:var(--jy-ink)}
    button:focus-visible{outline:2px solid var(--jy-blue);outline-offset:1px}
    svg{display:block;flex:none;width:16px;height:16px}
    .mark{color:var(--jy-blue);width:21px;height:21px}
    @media(prefers-reduced-motion:no-preference){button{transition:background .15s,color .15s}}
  `;
  const panelCSS=theme+`
    dialog{position:fixed;background:var(--jy-paper);color:var(--jy-ink);
      padding:0;margin:auto;border-radius:16px;border:1px solid var(--jy-line);
      box-shadow:0 20px 85px #0d132c36;width:min(562px,94vw);max-height:min(740px,82dvh);
      font:14px/1.65 var(--jy-font);overscroll-behavior:contain;scrollbar-width:thin;
      scrollbar-color:var(--jy-line) transparent}
    dialog::backdrop{background:light-dark(#141a323f,#04060b96);backdrop-filter:blur(2px)}
    header,footer,.user{display:flex;align-items:center;gap:8px}
    header{position:sticky;top:0;z-index:1;background:var(--jy-paper);padding:15px 17px 15px 22px;
      font-weight:650;font-size:16px;border-bottom:1px solid var(--jy-line)}
    header .mark{width:24px;height:24px}
    header button{margin-left:auto;width:30px;height:30px;padding:0}
    header button svg{width:19px;height:19px}
    header b,.user span{font:600 12px/18px var(--jy-font);border-radius:5px;background:var(--jy-fill);
      color:var(--jy-dim);padding:1px 6px}
    section{padding:17px 23px}
    section+section{border-top:1px solid var(--jy-line)}
    .user{flex-wrap:wrap;gap:7px}
    .user span{font-size:11px;line-height:16px;padding:0 5px}
    b,p,small{overflow-wrap:anywhere;white-space:pre-wrap}
    p{margin:7px 0 8px;max-height:180px;overflow:auto}
    small{display:block;color:var(--jy-dim);font:12px/1.65 var(--jy-font)}
    footer{flex-wrap:wrap;gap:3px;margin:13px -7px -2px 0}
    footer:empty{display:none}
    .reveal{color:var(--jy-blue);background:var(--jy-tint);margin-right:auto}
    .reveal:hover{color:var(--jy-blue);background:color-mix(in srgb,#365af4 18%,var(--jy-paper))}
    .block:hover{color:light-dark(#be3041,#ff99a2)}
    @media(max-width:400px){header,section{padding:14px}button{padding-inline:7px}}
  `;
  function rowUI(r){
    const root=r.body;
    let button=root.querySelector('[data-jy-trigger]');
    if(!button){
      const foot=root.querySelector('#footer');
      if(!foot)return;
      const ss=make('style');ss.setAttribute('data-jy-ui','');
      ss.textContent=`
        :host([data-jy-hide]){display:none!important}
        #footer{position:relative}
        button[data-jy-trigger]{position:absolute;right:42px;top:50%;transform:translateY(-50%);
          z-index:1;opacity:0;pointer-events:none;border:0;background:var(--bg1,transparent);
          padding:2px 6px;font:12px/18px "Microsoft YaHei UI",sans-serif;border-radius:5px;
          color:var(--text2,#787f8f);cursor:pointer;display:flex;align-items:center;gap:4px}
        button[data-jy-trigger] svg{width:16px;height:16px}
        :host(:hover) button[data-jy-trigger],button[data-jy-trigger]:focus-visible{opacity:1;pointer-events:auto}
        button[data-jy-trigger]:hover{color:var(--brand_blue,#426bfa)}
        button[data-jy-trigger][hidden]{display:none}
        @media(max-width:850px){button[data-jy-trigger]{right:32px}}
      `;
      root.append(ss);
      button=action('禁渔期',()=>{const item=entries.find(x=>x.el===r.el);if(item)openPanel([item])});
      button.prepend(JYIcon('fish'));
      button.setAttribute('data-jy-trigger','');button.setAttribute('data-jy-ui','');
      button.title='查看依据、屏蔽或始终显示这个账号';
      foot.append(button);
    }
    button.hidden=!options.enabled;
  }
  function ensureBar(feed){
    if(bar?.isConnected&&bar.parentElement===feed.parentElement)return;
    bar?.remove();
    bar=make('div');bar.id='jy-bar';bar.setAttribute('data-jy-ui','');
    const sh=bar.attachShadow({mode:'open'});
    style(sh,theme+`
      :host{display:block}
      .line{display:flex;align-items:center;gap:4px;flex-wrap:wrap;color:var(--jy-dim);
        font:13px/20px var(--jy-font);background:var(--jy-fill);border-radius:9px;
        padding:6px 9px 6px 13px;margin:2px 0 14px}
      .mark{margin-right:4px}
      span{margin-right:auto}
      button{font-size:13px}
      .list{color:var(--jy-blue)}
    `);
    const line=make('div','line');summary=make('span');
    const list=action('查看明细',()=>openPanel(entries.filter(x=>x.risk.hide),true),'list');
    const peek=action('临时显示',()=>{showing=!showing;refresh()});peek.id='peek';
    const icon=JYIcon('fish');icon.classList.add('mark');
    line.append(icon,summary,list,peek);sh.append(line);
    feed.before(bar);
  }
  async function changeRule(r,mode){
    const result=await J.rule(r.uid,r.name,mode).catch(()=>null);
    if(result?.ok){drawer?.close();schedule()}
    else if(drawer)drawer.querySelector('header span').textContent='保存失败，请刷新后重试';
  }
  function openPanel(list,filtered=false){
    if(!list.length)return;
    if(!drawer?.isConnected){
      const host=make('div');host.id='jy-panel';host.setAttribute('data-jy-ui','');
      const sh=host.attachShadow({mode:'open'});
      style(sh,panelCSS);
      drawer=make('dialog');drawer.setAttribute('aria-labelledby','heading');
      sh.append(drawer);document.body.append(host);
    }
    const head=make('header'),logo=JYIcon('fish'),title=make('span','',filtered?'过滤明细':'评论详情');
    logo.classList.add('mark');title.id='heading';title.setAttribute('role','status');
    const close=action('',()=>drawer.close());
    close.title='关闭';close.setAttribute('aria-label','关闭');close.append(JYIcon('close'));
    head.append(logo,title);
    if(filtered)head.append(make('b','',list.length+' 条'));
    head.append(close);drawer.replaceChildren(head);
    for(const r of list){
      const part=make('section'),ft=make('footer'),rule=options.lists[r.uid]?.rule;
      const user=make('div','user');user.append(make('b','',r.name));
      if(r.level!==null)user.append(make('span','','Lv'+r.level));
      part.append(user,make('p','',r.text||'图片评论'),
        make('small','',[r.risk.strictReason,...r.risk.why].filter(Boolean).join(' · ')||'未命中过滤条件'));
      if(r.risk.hide){
        const reveal=action(override.has(r.key)?'重新隐藏':'只显示这条',()=>{
          if(override.has(r.key))override.delete(r.key);else override.add(r.key);drawer.close();refresh();
        },'reveal');
        reveal.prepend(JYIcon('eye'));ft.append(reveal);
      }
      if(!r.pin&&!r.owner){
        if(rule!=='allow')ft.append(action('始终显示',()=>changeRule(r,'allow')));
        if(rule!=='deny')ft.append(action('屏蔽此账号',()=>changeRule(r,'deny'),'block'));
        if(rule)ft.append(action('移出名单',()=>changeRule(r,'none')));
      }
      part.append(ft);drawer.append(part);
    }
    if(!drawer.open)drawer.showModal();
    drawer.scrollTop=0;
  }
  function restore(){
    for(const x of entries){
      x.el.removeAttribute('data-jy-hide');
      const t=x.body.querySelector('[data-jy-trigger]');if(t)t.hidden=true;
    }
    if(bar)bar.hidden=true;
    drawer?.close();hidden=0;
  }
  function checkVideo(){
    if(video===J.video())return;
    restore();video=J.video();entries=[];override.clear();counted.clear();removed.clear();showing=false;resetWatches();schedule();
  }
  function resetWatches(){observer.disconnect();observed=new WeakSet()}
  function refresh(){
    if(!options)return;
    checkVideo();dirty=false;
    if(!options.enabled||!video){restore();resetWatches();return}
    if(++runs%40===0)resetWatches();
    const host=document.querySelector('#commentapp bili-comments, bili-comments');
    const app=watch(host?.shadowRoot),feed=app?.querySelector('#feed');
    if(!feed){lastBody=null;entries=[];hidden=0;bar?.remove();drawer?.close();return}
    lastBody=feed;
    ensureBar(feed);
    const next=[];
    for(const thread of feed.querySelectorAll('bili-comment-thread-renderer')){
      const area=watch(thread.shadowRoot);if(!area)continue;
      const r=getRow(area.querySelector('bili-comment-renderer'),'',thread);
      if(r)next.push(r);
      for(const container of area.querySelectorAll('bili-comment-replies-renderer')){
        const body=watch(container.shadowRoot);if(!body)continue;
        for(const x of body.querySelectorAll('bili-comment-reply-renderer')){
          const child=getRow(x,r?.rid||'reply',thread);
          if(child)next.push(child);
        }
      }
    }
    entries=next.filter(r=>!removed.has(r.rid));
    for(const r of next)if(removed.has(r.rid))r.el.setAttribute('data-jy-hide','');
    const title=document.querySelector('#viewbox_report h1,h1.video-title')?.textContent||document.title.split('_哔哩哔哩')[0];
    const analysis=J.analyze(entries,options,title);
    let matches=0,added=0;hidden=0;
    entries.forEach((r,i)=>{
      const risk=r.risk=analysis[i];
      rowUI(r);
      const hide=risk.hide&&!showing&&!override.has(r.key);
      if(risk.hide)matches++;
      if(hide){
        hidden++;
        if(!counted.has(r.key)){counted.add(r.key);added++}
      }
      r.el.toggleAttribute('data-jy-hide',hide);
    });
    bar.hidden=!matches;
    summary.textContent=showing?'禁渔期 · 正在显示 '+matches+' 条命中评论':'禁渔期 · 已隐藏 '+hidden+' 条评论';
    bar.shadowRoot.getElementById('peek').textContent=showing?'恢复过滤':'临时显示';
    if(added)chrome.runtime.sendMessage({kind:'count',count:added}).catch(()=>{});
  }
  function schedule(){
    dirty=true;if(timer||document.hidden)return;
    timer=setTimeout(()=>{timer=0;refresh()},145);
  }
  function wake(){
    if(!chrome.runtime?.id){clearInterval(pendingPass);resetWatches();restore();return}
    if(document.hidden)return;
    checkVideo();
    if(options?.enabled&&(dirty||!lastBody?.isConnected||!bar?.isConnected||
       lastBody.querySelectorAll('bili-comment-thread-renderer').length!==entries.filter(e=>!e.root).length))schedule();
  }
  J.drop=rid=>{if(rid)removed.add(rid);schedule()};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()});
  window.addEventListener('pageshow',schedule);
  window.addEventListener('popstate',schedule);
  chrome.storage.onChanged.addListener(async(changes,area)=>{
    if(area==='local'&&(changes.options||changes.lists)){
      options=await J.settings();showing=false;override.clear();drawer?.close();refresh();
    }
  });
  chrome.runtime.onMessage.addListener((m,sender,reply)=>{
    if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL('popup.html')))return;
    if(m.kind==='status'||m.kind==='peek'){
      checkVideo();
      if(m.kind==='peek'&&options?.enabled){showing=!showing;refresh()}
      reply({video,seen:options?.enabled?entries.length:0,hidden,matched:options?.enabled?entries.filter(r=>r.risk.hide).length:0,showing});
    }
  });
  J.settings().then(o=>{options=o;refresh();pendingPass=setInterval(wake,1800)});
})();
