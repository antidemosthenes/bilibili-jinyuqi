'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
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
