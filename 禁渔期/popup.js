'use strict';
const $=id=>document.getElementById(id);
const descriptions={gentle:'只隐藏有明显自动回复特征的评论。',normal:'结合账号特征、主动 @ 和重复话术判断。',strict:'额外识别 AI 署名、同楼回复和模板复述，可能误伤。'};
let config,tab,stats;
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
  renderNames();setStatus();
}
async function getStats(kind='status'){
  if(tab?.id)stats=await chrome.tabs.sendMessage(tab.id,{kind},{frameId:0}).catch(()=>null);
  setStatus();
}
function renderNames(){
  const parent=$('names');parent.replaceChildren();
  const q=$('search').value.trim().toLowerCase();
  function label(tag,txt){const el=document.createElement(tag);el.textContent=txt;return el}
  for(const [uid,entry] of Object.entries(config.lists)){
    if(!(entry.name+' '+uid).toLowerCase().includes(q))continue;
    const r=label('div','');r.className='person '+(entry.rule==='allow'?'allow':'deny');
    const name=label('span',entry.name);name.append(label('small','UID '+uid));
    const remove=label('button','移除');remove.onclick=()=>JY.rule(uid,entry.name,'none').catch(showError);
    remove.setAttribute('aria-label','移除 '+entry.name);
    r.append(name,label('b',entry.rule==='allow'?'白名单':'已屏蔽'),remove);parent.append(r);
  }
  if(!parent.children.length)parent.append(label('small',q?'未找到匹配的账号。':'把鼠标移到视频评论上，点击「禁渔期」即可管理该账号。'));
}
function showError(){ $('err').hidden=false;$('err').textContent='保存失败，请重新打开插件。' }
async function save(key,value){
  config[key]=value;
  const {enabled,strength,summons}=config;
  render();
  try{await chrome.storage.local.set({options:{enabled,strength,summons}});setTimeout(()=>getStats(),180)}
  catch{showError()}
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
  $('manage').onclick=()=>{$('roster').hidden=false;$('home').hidden=true;$('search').focus()};
  $('back').onclick=()=>{$('roster').hidden=true;$('home').hidden=false;$('manage').focus()};
  $('search').oninput=renderNames;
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
