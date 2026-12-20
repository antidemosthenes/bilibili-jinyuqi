'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('../禁渔期/engine.js');
const source = fs.readFileSync(__dirname+'/../禁渔期/worker.js','utf8');
const popup='chrome-extension://test/popup.html';

function worker(lists={}) {
  let receive;
  const state = {lists, writes:0, fail:false};
  const chrome = {
    runtime:{id:'test',getURL:path=>'chrome-extension://test/'+path,onMessage:{addListener(fn){receive=fn}}},
    storage:{local:{
      async get(){return {lists:structuredClone(state.lists)}},
      async set(data){
        if(state.fail)throw Error('storage full');
        state.lists=structuredClone(data.lists);
        state.writes++;
      }
    }}
  };
  vm.runInNewContext(source,{chrome,crypto});
  state.send = (msg,sender={id:'test',tab:{}}) => new Promise(resolve => {
    const accepted=receive(msg,sender,resolve);
    if(!accepted)resolve(null);
  });
  state.import=text=>state.send({kind:'importLists',text},{id:'test',url:popup});
  return state;
}

const block = (...accounts) => ({kind:'blockBatch',accounts});
const undo = batch => ({kind:'undoBatch',batch});
const entry = uid => ({uid,name:'观众'+uid});
const manual = (uid,rule) => ({kind:'list',...entry(uid),rule});

function analyzeRows(rows,summons=true){
  const risks=JY.analyze(rows,{strength:'strict',summons});
  return rows.map((r,i)=>({...r,key:r.rid||r.uid+'|'+r.text,risk:risks[i]}));
}

test('仅召唤的作者不屏蔽，另有命中评论的作者和机器人的回复分别按 UID 屏蔽一次',async()=>{
  const w=worker();
  const rows=analyzeRows([
    {...entry('1'),text:'@云的肥鱼 帮我总结一下',rid:'99'},
    {...entry('1'),text:'本评论由 AI 生成。'},
    {...entry('2'),name:'云的肥鱼',text:'本回复由 AI 生成。',root:'99'},
    {...entry('3'),text:'@DeepSeek'},
    {...entry('4'),text:'@豆包 帮忙分析一下这段视频'},
    {...entry('1'),text:'本评论由 AI 自动生成。'},
    {...entry('3'),text:'@云的肥鱼 帮我总结'}
  ]);
  assert.ok(rows.every(r=>r.risk.hide));
  assert.deepEqual(rows.map(r=>r.risk.summon),[true,false,false,true,true,false,true]);
  const candidates=JY.batchCandidates(rows);
  const accounts=JY.batchAccounts(candidates,rows,w.lists);
  assert.deepEqual([...accounts],[['1','观众1'],['2','云的肥鱼']]);
  assert.deepEqual(JY.batchAccounts(candidates,[...rows].reverse(),w.lists),accounts);
  const {count,batch}=await w.send(block(...Array.from(accounts,([uid,name])=>({uid,name}))));
  assert.equal(count,2);
  assert.deepEqual(Object.keys(w.lists),['1','2']);
  assert.equal((await w.send(undo(batch))).count,2);
  assert.deepEqual(w.lists,{});
});

test('只处理明细中仍然命中的非召唤评论，延迟加载的置顶和 UP 主标记仍保护整个账号',()=>{
  const [candidate,caller,late]=analyzeRows([
    {...entry('1'),text:'本评论由 AI 生成。'},
    {...entry('1'),text:'@Claude 帮我总结'},
    {...entry('2'),text:'本评论由 AI 生成。'}
  ]);
  const candidates=JY.batchCandidates([caller,candidate]);
  const ids=(current,lists={})=>[...JY.batchAccounts(candidates,current,lists).keys()];
  assert.deepEqual([...candidates],[[candidate.key,'1']]);
  assert.deepEqual(ids([candidate]),['1']);
  assert.deepEqual(ids([candidate,caller,late]),['1']);
  assert.deepEqual(ids([caller]),[]);
  assert.deepEqual(ids([candidate],{1:{rule:'allow'}}),[]);
  assert.deepEqual(ids([candidate],{1:{rule:'deny'}}),[]);
  assert.deepEqual(ids([{...candidate,risk:caller.risk}]),[]);
  assert.deepEqual(ids([{...candidate,uid:'4'}]),[]);
  assert.equal(JY.batchAccounts(JY.batchCandidates([caller]),[caller,candidate],{}).size,0);
  for(const protectedRow of [{...caller,pin:true},{...caller,owner:true}]){
    assert.deepEqual(ids([candidate,protectedRow]),[]);
  }
});

test('召唤开关仍控制显示，普通讨论、朋友和回复前缀不算召唤',()=>{
  const [caller]=analyzeRows([{...entry('1'),text:'@DeepSeek 帮我总结一下'}],false);
  assert.equal(caller.risk.summon,true);
  assert.equal(caller.risk.hide,false);
  const ordinary=analyzeRows([
    {...entry('1'),text:'今天用 DeepSeek 写了一份总结'},
    {...entry('2'),text:'@DeepSeek测评 帮我总结'},
    {...entry('3'),text:'@老同学 来看看'},
    {...entry('4'),text:'回复 @DeepSeek : 帮我总结',root:'99'},
    {...entry('5'),text:'@豆包 分析得很有道理'}
  ]);
  assert.ok(ordinary.every(r=>!r.risk.summon&&!r.risk.hide));
});

test('超过隐藏分数线的分析和解释请求仍按召唤处理',()=>{
  for(const text of ['@DeepSeek 分析下这段视频为什么会翻车','@豆包 给我解释一下这个故事的结局',
                     '@ＣｈａｔＧＰＴ，能不能讲讲这个视频里面发生了什么']){
    const input=[{...entry('1'),level:2,text}];
    const rows=analyzeRows(input);
    const {risk}=rows[0];
    assert.ok(risk.score>=JY.threshold.strict,text);
    assert.ok(risk.summon&&risk.hide,text);
    assert.equal(JY.batchCandidates(rows).size,0);
    assert.equal(analyzeRows(input,false)[0].risk.hide,false);
  }
});

test('导入按 UID 合并，保留本机选择和撤销记录，不导入外部批次标记',async()=>{
  const w=worker({1:{name:'原账号',rule:'allow'}});
  const {batch}=await w.send(block(entry('2')));
  const backup={
    1:{name:'冲突',rule:'deny'},2:{name:'同名',rule:'allow'},
    3:{name:'同名',rule:'deny',batch},'9007199254740993':{name:'鲸🐋',rule:'allow'}
  };
  const result=await w.import(JSON.stringify(backup));
  assert.ok(result.ok);
  assert.equal(result.count,2);
  assert.equal(result.skipped,2);
  assert.deepEqual(w.lists[1],{name:'原账号',rule:'allow'});
  assert.equal(w.lists[2].batch,batch);
  assert.deepEqual(w.lists[3],{name:'同名',rule:'deny'});
  assert.equal(w.lists['9007199254740993'].name,'鲸🐋');
  assert.equal((await w.import(JSON.stringify({lists:backup}))).count,0);
  assert.equal(w.writes,2);
  assert.equal((await w.send(undo(batch))).count,1);
  assert.equal(w.lists[3].rule,'deny');
});

test('无效名单整批拒绝，网页不能触发导入',async()=>{
  const w=worker();
  const valid={name:'甲',rule:'deny'};
  const text=JSON.stringify({1:valid});
  assert.equal(await w.send({kind:'importLists',text},{id:'test',url:'https://www.bilibili.com/'}),null);
  for(const bad of ['','null','[]','false','{','{"__proto__":{}}',
    JSON.stringify({'01':valid}),JSON.stringify({1:valid,2:null}),
    JSON.stringify({1:valid,2:{name:'乙',rule:'none'}}),
    JSON.stringify({2:{name:123,rule:'allow'}})]){
    const result=await w.import(bad);
    assert.equal(result.ok,false);
    assert.equal(result.invalid,true);
  }
  assert.deepEqual(w.lists,{});
  assert.equal(w.writes,0);
});

test('导入失败后可重试，和其他页面的名单修改串行保存',async()=>{
  const w=worker();
  const text=JSON.stringify({1:{name:'甲',rule:'deny'},2:{name:'乙',rule:'allow'}});
  w.fail=true;
  assert.equal((await w.import(text)).ok,false);
  assert.deepEqual(w.lists,{});
  w.fail=false;
  await Promise.all([w.send(manual('1','allow')),w.import(text),w.send(block(entry('3')))]);
  assert.deepEqual(Object.values(w.lists).map(r=>r.rule),['allow','allow','deny']);
});

test('重复设置和移除不存在的名单项不触发写入', async () => {
  const w=worker();
  await w.send(manual('1','none'));
  await w.send(manual('2','allow'));
  await w.send(manual('2','allow'));
  assert.equal(w.writes,1);
});

test('批量屏蔽去重，略过受保护、已屏蔽及无效账号，空操作不写入', async () => {
  const initial = {1:{name:'甲',rule:'allow'},2:{name:'乙',rule:'deny'}};
  const w = worker(initial);
  const request = block(entry('1'),entry('2'),entry('3'),entry('3'),null,entry('0'),
    entry('01'),entry(6),entry('7'.repeat(20)),{uid:'4',pin:true},{uid:'5',owner:true});
  const result = await w.send(request);
  assert.equal(result.count,1);
  assert.equal(w.lists[3].rule,'deny');
  assert.equal(w.lists[3].batch,result.batch);
  assert.equal((await w.send(request)).count,0);
  assert.equal((await w.send(block())).count,0);
  assert.equal(w.writes,1);
  assert.equal((await w.send(undo(result.batch))).count,1);
  assert.deepEqual(w.lists,initial);
  assert.equal((await w.send(undo(result.batch))).count,0);
  assert.equal(w.writes,2);
});

test('跨页面的批次和手动修改串行保存，撤销只影响本批未改动的账号', async () => {
  const w = worker();
  const [,a,b] = await Promise.all([
    w.send(manual('1','allow')),
    w.send(block(...['1','2','3','4'].map(entry))),
    w.send(block(entry('2'),entry('5')))
  ]);
  assert.equal(a.count,3);
  assert.equal(b.count,1);
  await w.send(manual('2','allow'));
  await w.send(manual('3','none'));
  await w.send(manual('3','deny'));
  assert.equal((await w.send(undo(a.batch))).count,1);
  assert.deepEqual(Object.keys(w.lists),['1','2','3','5']);
  assert.equal(w.lists[1].rule,'allow');
  assert.equal(w.lists[2].rule,'allow');
  assert.equal(w.lists[3].rule,'deny');
  assert.equal(w.lists[5].batch,b.batch);
});

test('保存或撤销失败时可重试，不报告成功', async () => {
  const w = worker();
  w.fail=true;
  assert.equal((await w.send(block(entry('9')))).ok,false);
  assert.deepEqual(w.lists,{});
  w.fail=false;
  const result = await w.send(block(entry('9')));
  w.fail=true;
  assert.equal((await w.send(undo(result.batch))).ok,false);
  assert.equal(w.lists[9].rule,'deny');
  w.fail=false;
  assert.equal((await w.send(undo(result.batch))).count,1);
});
