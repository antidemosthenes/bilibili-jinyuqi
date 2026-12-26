// Modified by antidemosthenes for Aggro filtering, paged lists and JSON backups.
'use strict';
const $=id=>document.getElementById(id);
const descriptions={gentle:'只隐藏有明显自动回复特征的评论。',normal:'结合账号特征、主动 @ 和重复话术判断。',strict:'额外过滤模板短评和角色口吻的复述，可能误伤玩笑。'};
let config,tab,stats;
const pageSize=50;
let rosterPage=0;
function showValue(id,value){
  if($(id).textContent!==value)$(id).textContent=value;
}
function setStatus(){
  const ok=!!stats?.video, active=ok&&config.enabled;
  $('review').disabled=!ok;
  showValue('context',active?'本页已隐藏':!ok?'未检测到视频':'过滤已暂停');
  document.querySelector('.stat').toggleAttribute('data-inactive',!active);
  showValue('count',active?String(stats.hidden):'—');
  $('count').toggleAttribute('data-long',stats?.hidden>999);
  $('unit').hidden=!active;
  $('peek').hidden=!active||!stats?.matched;
  $('peek').querySelector('span').textContent=stats?.showing?'恢复过滤':'临时显示';
  showValue('status',!ok?'请打开或刷新 B 站视频页':!active?'开启后自动过滤评论':stats.seen?'已检查 '+stats.seen+' 条评论':'滚动到评论区后开始识别');
  $('reviewHint').textContent=ok?'审核自己的稿件，删除前逐批确认':'在自己的 B 站视频页使用';
}
function render(){
  $('enable').checked=config.enabled;
  $('switchLabel').textContent=config.enabled?'已开启':'已暂停';
  $('summon').checked=config.summons;
  for(const b of document.querySelectorAll('[data-value]'))b.setAttribute('aria-pressed',String(config.strength===b.dataset.value));
  $('desc').textContent=descriptions[config.strength];
  $('listCount').textContent=Object.keys(config.lists).length+' 个账号';
  if(!$('roster').hidden){showAvatarStatus();renderNames()}
  setStatus();
}
async function getStats(kind='status'){
  if(tab?.id)stats=await chrome.tabs.sendMessage(tab.id,{kind},{frameId:0}).catch(()=>null);
  setStatus();
}
function showAvatarStatus(paused=false){
  let blocked=0,saved=0;
  for(const uid in config.lists){
    const entry=config.lists[uid];
    if(entry.rule!=='deny')continue;
    blocked++;
    if(entry.avatarId)saved++;
  }
  const hint=blocked===saved?'':paused?' · 查询暂停，稍后重开名单可重试':' · 仅向 B 站查询缺失项';
  showValue('avatarStatus',blocked?'屏蔽账号头像标识 '+saved+'/'+blocked+hint:'');
  return saved<blocked;
}
function renderNames(){
  const parent=$('names');
  const q=$('search').value.trim().toLowerCase();
  const all=Object.keys(config.lists);
  const ids=q?all.filter(uid=>uid.includes(q)||config.lists[uid].name.toLowerCase().includes(q)):all;
  const pages=Math.ceil(ids.length/pageSize);
  rosterPage=Math.max(0,Math.min(pages-1,rosterPage));
  $('rosterPages').hidden=pages<=1;
  $('prev').disabled=!rosterPage;
  $('next').disabled=rosterPage+1>=pages;
  $('page').textContent=(rosterPage+1)+' / '+pages;
  function label(tag,txt=''){const el=document.createElement(tag);el.textContent=txt;return el}
  const rows=ids.slice(rosterPage*pageSize,(rosterPage+1)*pageSize).map(uid=>{
    const entry=config.lists[uid];
    const r=label('div','');r.className='person '+(entry.rule==='allow'?'allow':'deny');
    const name=label('span',entry.name);name.append(label('small','UID '+uid));
    const remove=label('button','移除');
    remove.onclick=async()=>{
      remove.disabled=true;
      const result=await JY.rule(uid,entry.name,'none').catch(()=>null);
      if(!result?.ok){remove.disabled=false;showError()}
    };
    remove.setAttribute('aria-label','移除 '+entry.name);
    r.append(name,label('b',entry.rule==='allow'?'白名单':'已屏蔽'),remove);
    return r;
  });
  if(!rows.length)rows.push(label('small',q?'未找到匹配的账号。':'在评论旁点「禁渔期」即可管理账号。'));
  parent.replaceChildren(...rows);
}
function showPage(page){
  rosterPage=page;renderNames();$('names').scrollTop=0;
}
function transferStatus(message,error=false){
  $('transferStatus').classList.toggle('error',error);
  $('transferStatus').textContent=message;
}
async function transfer(operation){
  $('importLists').disabled=$('exportLists').disabled=true;
  transferStatus('');
  try{await operation()}
  catch(error){
    if(error.name!=='AbortError')transferStatus('文件读写失败，请检查文件和保存位置后重试。',true);
  }finally{
    $('importLists').disabled=$('exportLists').disabled=false;
  }
}
async function exportLists(){
  const handle=await window.showSaveFilePicker({
    suggestedName:'jinyuqi-lists.json',
    types:[{description:'禁渔期名单',accept:{'application/json':['.json']}}]
  });
  const lists={};
  for(const uid of Object.keys(config.lists)){
    const {name,rule,avatarId}=config.lists[uid];
    lists[uid]={name,rule,avatarId:rule==='deny'?avatarId:undefined};
  }
  const stream=await handle.createWritable();
  try{
    await stream.write(JSON.stringify(lists));
    await stream.close();
  }catch(error){
    await stream.abort().catch(()=>{});
    throw error;
  }
  transferStatus('已导出 '+Object.keys(lists).length+' 个账号。');
}
async function importLists(file){
  if(file.size>16*1024*1024){
    transferStatus('文件超过 16 MiB，请选择较小的名单文件。',true);
    return;
  }
  const text=await file.text();
  const result=await chrome.runtime.sendMessage({kind:'importLists',text}).catch(()=>null);
  if(result?.invalid)transferStatus('名单格式有误，未导入。请选择禁渔期名单 JSON 文件。',true);
  else if(!result?.ok)transferStatus('保存失败，请检查本机存储空间后重试。',true);
  else{
    transferStatus('新增 '+result.count+'，从备份补全头像 '+result.updated+'，跳过 '+result.skipped+'。');
  }
}
function showError(){ $('err').hidden=false;$('err').textContent='保存失败，请重新打开插件。' }
async function save(key,value){
  config[key]=value;
  const {enabled,strength,summons}=config;
  render();
  try{await chrome.storage.local.set({options:{enabled,strength,summons}});setTimeout(()=>getStats(),180)}
  catch{showError();config=await JY.settings();render()}
}
async function init(){
  $('version').textContent='本地识别 · v'+chrome.runtime.getManifest().version;
  [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  config=await JY.settings();render();
  const total=n=>$('total').textContent='累计隐藏 '+Number(n||0).toLocaleString()+' 条';
  total((await chrome.storage.local.get('total')).total);
  $('enable').onchange=e=>save('enabled',e.target.checked);
  $('summon').onchange=e=>save('summons',e.target.checked);
  for(const b of document.querySelectorAll('[data-value]'))b.onclick=()=>save('strength',b.dataset.value);
  $('peek').onclick=()=>getStats('peek');
  $('manage').onclick=async()=>{
    $('roster').hidden=false;$('home').hidden=true;showPage(0);$('search').focus();
    if(!showAvatarStatus())return;
    const result=await chrome.runtime.sendMessage({kind:'loadAvatars'}).catch(()=>null);
    if(!result?.ok&&!$('roster').hidden)showAvatarStatus(true);
  };
  $('back').onclick=()=>{$('roster').hidden=true;$('names').replaceChildren();$('home').hidden=false;$('manage').focus()};
  $('search').oninput=()=>showPage(0);
  $('exportLists').onclick=()=>transfer(exportLists);
  $('importLists').onclick=()=>$('listFile').click();
  $('listFile').onchange=e=>{
    const file=e.target.files[0];
    e.target.value='';
    if(file)transfer(()=>importLists(file));
  };
  $('prev').onclick=()=>showPage(rosterPage-1);
  $('next').onclick=()=>showPage(rosterPage+1);
  $('review').onclick=async()=>{
    if(!stats?.video)return;
    await chrome.tabs.create({url:chrome.runtime.getURL('review.html')+'#'+tab.id+'/'+stats.video});
    window.close();
  };
  chrome.storage.onChanged.addListener((c,area)=>{
    if(area!=='local')return;
    if(c.total)total(c.total.newValue);
    if(c.lists){config.lists=c.lists.newValue||{};render()}
  });
  await getStats();
  setInterval(()=>getStats(),1600);
}
init().catch(showError);
