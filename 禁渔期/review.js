// Modified by antidemosthenes to release stale review data and reduce repeated rendering.
'use strict';
const $=id=>document.getElementById(id), pageSize=24;
const route=location.hash.match(/^#([1-9]\d*)\/(BV[A-Za-z0-9]{10}|av\d+)$/);
const original=Number(route?.[1]);
const stateLabels={high:'高度疑似',maybe:'需复核',other:'其余评论',keep:'已保护',accepted:'B 站已受理',failed:'失败',skipped:'已跳过',unknown:'结果待核对'};
const tabs=[...document.querySelectorAll('[data-filter]')];
let state='connecting',port,session,rows=[],byId=new Map(),selected=new Set(),filtered=[],page=0,filter='high',ticket=null,expiration;
function send(kind,params={}){
  if(!port)return;
  try{port.postMessage({kind,...params})}catch{lost()}
}
function el(tag,txt,cls){
  const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x;
}
const group=r=>r.guard?'protected':r.group;
const eligible=r=>r&&!r.guard&&!r.result&&['high','maybe'].includes(r.group);
function status(title,info='',error=false){
  $('state').textContent=title;$('info').textContent=info;$('state').classList.toggle('error',error);
}
function totals(s){
  return '已受理 '+s.accepted+' · 跳过 '+s.skipped+' · 失败 '+s.failed+' · 待核对 '+s.unknown+' · 未执行 '+s.pending;
}
function controls(){
  document.body.dataset.state=state;
  $('scan').hidden=['scanning','deleting','lost'].includes(state);
  $('scan').disabled=!['retry','ready','list'].includes(state);
  $('scan').textContent=state==='retry'?'重新核验权限':state==='list'?'重新扫描':'扫描当前视频';
  $('scan').prepend(JYIcon(state==='list'||state==='retry'?'refresh':'scan'));
  $('stop').hidden=state!=='scanning';
  $('bar').hidden=!['scanning','deleting'].includes(state);
  $('result').hidden=!['list','deleting','waiting'].includes(state);
  $('selection').hidden=$('result').hidden;
  $('tips').hidden=!$('result').hidden;
  $('prepare').hidden=state==='deleting';
  $('halt').hidden=state!=='deleting';
  updateSelection();
}
function discard(){
  clearTimeout(expiration);ticket=null;
  if($('confirm').open)$('confirm').close();
  $('agree').checked=false;$('execute').disabled=true;$('preview').replaceChildren();
}
function lost(reason){
  if(state==='lost')return;
  const prior=state;
  discard();reset();state='lost';session=null;
  port?.disconnect();port=null;controls();
  status(reason||'原视频标签已关闭或切换','请在原稿件重新打开「禁渔期 Aggro」。'+
    (prior==='deleting'?'已中止后续删除，提交中的结果需回到视频核对。':''),true);
}
function reset(){
  rows=[];filtered=[];byId.clear();selected.clear();page=0;filter='high';$('q').value='';
  $('entries').replaceChildren();$('past').hidden=true;
}
function updateSelection(){
  const n=selected.size;
  $('explain').hidden=!!n||state==='deleting';
  $('selHint').hidden=!$('explain').hidden;
  $('clear').hidden=!n||state==='deleting';
  let covered=0,count=0;
  if(state==='list'||state==='waiting'){
    for(const r of filtered){
      if(selected.has(r.rid))covered++;
      else if(r.group==='high'&&eligible(r))count++;
    }
    $('selected').textContent='已选 '+n+' 条';
    $('selHint').textContent=n>covered?'含其他筛选条件下的 '+(n-covered)+' 条，确认页会列出全部原文。':'下一步核对原文，授权后才会删除。';
  }
  const scope=filtered.length>pageSize?'跨页选中':$('q').value.trim()?'选中匹配的':'选中';
  $('choose').textContent=scope+'高度疑似 ('+count+')';
  $('choose').title='仅选择当前筛选结果中可处理的高度疑似评论';
  $('choose').hidden=!count||state==='deleting';
  $('choose').disabled=state!=='list'||!count;
  $('prepare').disabled=$('clear').disabled=state!=='list'||!n;
}
$('prepare').prepend(JYIcon('trash'));
function dates(ts){return ts?new Date(ts*1000).toLocaleString('zh-CN',{hour12:false}):''}
function addRow(r){
  const row=el('article',undefined,'grid'),cb=el('input'),content=el('div',undefined,'content');
  cb.type='checkbox';cb.checked=selected.has(r.rid);cb.disabled=state!=='list'||!eligible(r);
  cb.setAttribute('aria-label','选择 '+r.name+' 的评论');
  row.classList.toggle('checked',cb.checked);
  cb.onchange=()=>{
    if(!eligible(r)||state!=='list')return;
    if(cb.checked)selected.add(r.rid);else selected.delete(r.rid);
    row.classList.toggle('checked',cb.checked);updateSelection();
  };
  const more=el('details'),identity=el('summary',undefined,'ident');
  identity.title='账号与上下文';
  identity.setAttribute('aria-label',r.name+' 的账号与上下文');
  identity.append(el('b',r.name),el('span',r.level===null?'等级未知':'Lv'+r.level,'level'),JYIcon('right'));
  if(r.root)identity.append(el('span','楼中楼','reply'));
  const time=el('time',r.ctime?new Date(r.ctime*1000).toLocaleString('zh-CN',{
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false
  }):'');
  time.title=dates(r.ctime);identity.append(time);
  more.append(identity,el('p','UID '+r.uid+'　·　'+(r.sign||'无公开签名')));
  if(r.root)more.append(el('p','主楼　'+(byId.get(r.root)?.text||'请从原评查看完整上下文')));
  if(r.guard&&r.count>0)more.append(el('p','为避免影响其他人的回复，插件不会批量删除这个主楼。'));
  content.append(more,el('p',r.text||'非文字评论','comment'));

  const why=el('div',undefined,'reason'),tools=el('div',undefined,'rowActions');
  if(r.guard||r.result||filter==='all'){
    const label=r.result?stateLabels[r.result]:r.guard||stateLabels[r.group];
    why.append(el('b',label,r.result||(r.guard?'keep':r.group)));
  }
  const reasons=r.note?[r.note]:r.why.filter(v=>v!==r.guard);
  if(!reasons.length&&!r.guard&&!r.result)reasons.push('无明显自动评论特征');
  for(const reason of reasons)why.append(el('span',reason));
  const link=el('a');
  link.href='https://www.bilibili.com/video/'+session.bvid+'/#reply'+r.rid;
  link.title='查看原评';link.setAttribute('aria-label','查看 '+r.name+' 的原评');
  link.target='_blank';link.rel='noopener noreferrer';link.append(JYIcon('open'));
  if(!r.guard&&!r.result&&state==='list'&&r.group!=='other'){
    const keep=el('button','加入白名单');
    keep.title='加入白名单';keep.setAttribute('aria-label','将 '+r.name+' 加入白名单');
    keep.prepend(JYIcon('add'));
    keep.onclick=async e=>{
      if(!e.isTrusted||state!=='list')return;
      keep.disabled=true;
      const ans=await chrome.runtime.sendMessage({kind:'list',uid:r.uid,name:r.name,rule:'allow'}).catch(()=>null);
      if(!ans?.ok){keep.disabled=false;status('白名单保存失败','请稍后再试。',true)}
    };
    tools.append(keep);
  }
  tools.append(link);row.append(cb,content,why,tools);
  return row;
}
function render(){
  const q=$('q').value.toLowerCase().trim();
  const matched=q?rows.filter(r=>(r.name+' '+r.uid+' '+r.text).toLowerCase().includes(q)):rows;
  const counts={all:matched.length,high:0,maybe:0,protected:0,other:0};
  for(const r of matched)counts[group(r)]++;
  for(const t of tabs){
    const key=t.dataset.filter;
    t.setAttribute('aria-pressed',String(filter===key));
    t.querySelector('span').textContent=counts[key];
  }
  filtered=filter==='all'?matched:matched.filter(r=>filter===group(r));
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  page=Math.min(page,pages-1);
  $('subset').textContent='共 '+filtered.length+' 条';
  $('explain').textContent=({high:'请核对原文和识别依据，支持批量勾选。',maybe:'请逐条核对并勾选。',protected:'受保护的评论仅供查看。',all:'仅未受保护的疑似自动评论可加入清单。'})[filter];
  $('entries').replaceChildren(...filtered.slice(page*pageSize,(page+1)*pageSize).map(addRow));
  if(!filtered.length)$('entries').append(el('p',q?'没有符合搜索条件的评论。':'此分类暂无评论。','empty'));
  $('pages').hidden=pages<=1;
  $('prev').disabled=page===0;$('next').disabled=page>=pages-1;
  $('page').textContent=(page+1)+' / '+pages;
  updateSelection();
}
function cancel(){
  if(state!=='waiting')return;
  discard();send('cancel');
  if(state==='lost')return;
  state='list';controls();render();
}
function preview(m){
  if(state!=='waiting'||!m.keys?.length||m.keys.length!==selected.size||
     !m.keys.every(k=>selected.has(k)&&eligible(byId.get(k)))){cancel();return}
  ticket=m.token;
  const n=m.keys.length;
  $('confirmTitle').textContent='确认删除这 '+n+' 条评论？';
  $('summary').textContent=session.name+' · '+session.bvid+' · '+session.title;
  $('execute').textContent='确认删除 '+n+' 条';
  $('agree').checked=false;$('execute').disabled=true;
  $('preview').replaceChildren(...m.keys.map((k,i)=>{
    const r=byId.get(k),item=el('section');
    const meta=el('small');
    meta.append(el('b',r.name),el('span','UID '+r.uid),el('span',dates(r.ctime)),el('span',r.root?'楼中楼':'一级评论'));
    const text=el('div');text.append(meta,el('p',r.text));
    item.append(el('span',String(i+1)),text);
    return item;
  }));
  $('confirm').showModal();$('preview').scrollTop=0;
  expiration=setTimeout(()=>{cancel();status('本次授权已过期','请重新核对选择的评论。',true)},Math.max(0,m.until-Date.now()));
}
function onMessage(m){
  switch(m.kind){
    case 'busy': lost('该稿件已有一个审核页，请使用已打开的审核页。');break;
    case 'expired':lost('原视频标签已切换稿件。');break;
    case 'error':
      discard();reset();state='retry';controls();status(m.message,'没有执行删除。请保持视频页打开，再核验权限。',true);break;
    case 'ready':
      session=m;state='ready';$('title').textContent=m.title;$('account').textContent=m.name;
      $('account').parentElement.hidden=false;$('account').parentElement.title='投稿人 '+m.name;
      $('idLine').textContent=m.bvid;$('idLine').parentElement.hidden=false;
      $('source').hidden=false;
      controls();status('已核对投稿人身份','请保持原视频页打开，切换稿件后审核将失效。');
      chrome.storage.local.get('lastRun').then(({lastRun:s})=>{
        if(s?.bvid===m.bvid&&state==='ready'){$('past').hidden=false;$('past').textContent='上次操作　'+new Date(s.when).toLocaleString()+'　'+totals(s)}
      });break;
    case 'progress':
      status('已读取 '+m.count+' 条评论与回复','主评论第 '+m.page+' 页 · 已补读 '+m.subPages+' 页楼中楼。请保留原视频页。');break;
    case 'stopped':
      reset();state='ready';controls();status('扫描已停止','本次未完成的清单已清空。');break;
    case 'rows':
      if(state==='scanning')for(const item of m.items){rows.push(item);byId.set(item.rid,item)}
      break;
    case 'complete':{
      if(state!=='scanning'||m.count!==rows.length||byId.size!==rows.length){lost('扫描结果不完整，请重新进入。');break}
      state='list';filter=rows.some(r=>group(r)==='high')?'high':rows.some(r=>group(r)==='maybe')?'maybe':'all';
      $('bar').removeAttribute('value');controls();
      const children=rows.filter(r=>r.root).length;
      status('已扫描 '+rows.length+' 条　·　一级评论 '+(rows.length-children)+' 条　·　回复 '+children+' 条',
        (m.gaps?'有 '+m.gaps+' 个主楼未能读全回复。':'')+
        (m.reported&&m.reported!==rows.length?'站点标注总量为 '+m.reported+' 条，可能包含折叠或不可见内容。':''));
      render();break;
    }
    case 'confirm':preview(m);break;
    case 'invalid':cancel();status('授权过期或清单已变化','请重新核对。',true);break;
    case 'begin':
      state='deleting';controls();$('halt').disabled=false;$('bar').max=m.total;$('bar').value=0;
      $('selected').textContent='正在处理 '+m.total+' 条';$('selHint').textContent='停止后，已提交的请求仍会完成。';
      status('删除前正在逐条复核','若稿件权限、原文或楼中楼发生变化，会跳过或停止。');render();break;
    case 'item':{
      const r=byId.get(m.rid);if(!r)break;
      r.result=m.result;r.note=m.note;selected.delete(r.rid);
      $('bar').value++;$('selected').textContent='已处理 '+$('bar').value+' / '+$('bar').max+' 条';
      const index=filtered.slice(page*pageSize,(page+1)*pageSize).indexOf(r);
      if(index>=0)$('entries').children[index].replaceWith(addRow(r));
      break;
    }
    case 'finished':
      selected.clear();state='list';controls();render();
      status(totals(m.summary),m.reason||'请刷新原视频页查看结果。插件不会重试已提交的删除。',!!m.reason);
      $('state').scrollIntoView({block:'center'});break;
  }
}
$('source').onclick=e=>{e.preventDefault();chrome.tabs.update(original,{active:true}).catch(()=>lost())};
$('source').setAttribute('href','#');
$('scan').onclick=e=>{
  if(!e.isTrusted)return;
  if(state==='retry'){state='connecting';controls();send('open');return}
  if(!['list','ready'].includes(state))return;
  reset();state='scanning';controls();$('bar').removeAttribute('value');$('stop').disabled=false;
  status('正在扫描','扫描期间不会修改任何评论。');send('scan');
};
for(const b of [$('stop'),$('halt')])b.onclick=()=>{b.disabled=true;send('stop')};
$('choose').onclick=()=>{if(state==='list'){filtered.filter(r=>eligible(r)&&r.group==='high').forEach(r=>selected.add(r.rid));render()}};
$('clear').onclick=()=>{selected.clear();render()};
$('prepare').onclick=e=>{
  if(!e.isTrusted||state!=='list'||!selected.size)return;
  state='waiting';controls();render();send('prepare',{ids:[...selected]});
};
$('agree').onchange=e=>{$('execute').disabled=!e.isTrusted||!e.target.checked};
$('cancel').onclick=cancel;
$('confirm').oncancel=e=>{e.preventDefault();cancel()};
$('confirmation').onsubmit=e=>e.preventDefault();
$('execute').onclick=e=>{
  if(!e.isTrusted||!ticket||state!=='waiting'||!$('agree').checked||!$('confirm').open||$('execute').disabled)return;
  const token=ticket;discard();send('authorize',{confirmed:true,token});
};
function startResults(){
  page=0;render();
  if($('result').getBoundingClientRect().top<0)$('result').scrollIntoView();
}
for(const tab of tabs)tab.onclick=()=>{filter=tab.dataset.filter;startResults()};
$('q').oninput=startResults;
for(const b of [$('prev'),$('next')])b.onclick=()=>{page+=b===$('prev')?-1:1;render();$('result').scrollIntoView()};
chrome.storage.onChanged.addListener((change,area)=>{
  if(area!=='local'||!change.lists)return;
  if(state==='waiting')cancel();
  for(const r of rows)if(change.lists.newValue?.[r.uid]?.rule==='allow'){
    r.guard='白名单';selected.delete(r.rid);
  }
  if(['list','deleting'].includes(state))render();
});
if(!route)lost('请从 B 站视频页的插件弹窗进入 UP 主模式。');
else{
  port=chrome.tabs.connect(original,{name:'jy-review',frameId:0});
  port.onMessage.addListener(onMessage);
  port.onDisconnect.addListener(()=>{void chrome.runtime.lastError;lost()});
  send('open');
}
