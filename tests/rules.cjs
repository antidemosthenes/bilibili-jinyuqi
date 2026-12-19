// Modified by antidemosthenes to test video routes, account IDs and shared avatars.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),vm=require('node:vm'),fs=require('node:fs');
const root=__dirname+'/../禁渔期/';
require(root+'engine.js');
const src=fs.readFileSync(root+'platform.js','utf8');
vm.runInThisContext(src.replace('J.platform={','J.platform={md5,signed,normalized,pinSet,'));
const P=JY.platform;let n=0;
function eq(a,b,m){assert.deepEqual(a,b,m);n++}
const scripts=require(root+'manifest.json').content_scripts;
for(const prefix of ['/video/','/en/video/','/zh-Hans/video/']){
  for(const script of scripts)eq(script.matches.includes('https://www.bilibili.com'+prefix+'*'),true);
  for(const id of ['BV1234567890','av123']){
    globalThis.location=new URL('https://www.bilibili.com'+prefix+id+'/?p=2');
    eq(JY.video(),id);
  }
}
for(const url of ['https://www.bilibili.com/live/video/av123','https://www.bilibili.com/en/video/av123x','https://example.org/video/av123']){
  globalThis.location=new URL(url);
  eq(JY.video(),'');
}
delete globalThis.location;
eq(JY.numberId(Number.MAX_SAFE_INTEGER+1),'');
eq(JY.numberId('9007199254740993'),'9007199254740993');
eq(JY.numberId(['123']),'');
const defaults={name:'普通观众',level:2,text:'期待下期',uid:'1',root:''};
const photo='/bfs/face/'+'a'.repeat(32)+'.jpg';
const known={...defaults,avatar:photo,name:'林家的大肥鱼'};
const sharedPhoto=r=>r.why.includes('与疑似账号使用同一头像');
eq(JY.analyze([known,known]).map(sharedPhoto),[false,false]);
eq(JY.analyze([known,{...known,uid:'2'}]).map(sharedPhoto),[true,true]);
eq(JY.analyze([known,{...defaults,uid:'2',avatar:photo}]).map(sharedPhoto),[false,true]);
const test=(r,opt={})=>JY.analyze([{...defaults,...r}],opt)[0];
for(const text of ['我去，评论区好多肥鱼','这个视频讲的是deepseek和AI，你们都用过吗？','看完最服的是机器人，真是比排名更有用','@我的朋友 快来','回复 @某某的大肥鱼 : 这个要怎么做？','南鲸鱼好看','这是主人公最精彩的一集','这台显示器的颜色看着有点淡，可能是没校准','这个动画是怎么导出的？我也想学。']) eq(test({text}).hide,false,text);
eq(test({name:'林家的大肥鱼'}).hide,true);
eq(test({name:'林家的大肥鱼',level:6}).hide,false);
eq(test({name:'林家的大肥鱼',level:3},{strength:'strict'}).hide,true);
eq(test({name:'林家的大肥鱼'},{strength:'gentle'}).hide,false);
eq(test({level:6,sign:'这个账号由 DeepSeek 自动运营'}).hide,true);
eq(test({sign:'我不是AI机器人，我做人工智能测评'}).hide,false);
eq(test({sign:'本账号由AI托管',owner:true}).hide,false);
eq(test({name:'林家的大肥鱼',pin:true}).hide,false);
eq(test({name:'林家的大肥鱼'},{lists:{1:{rule:'allow'}}}).hide,false);
eq(test({},{lists:{1:{rule:'deny'}}}).hide,true);
eq(test({},{lists:{1:{rule:'deny'}}}).level,'other');
eq(test({text:'@云的肥鱼 帮我总结'}).hide,false);
eq(test({text:'@云的肥鱼 帮我总结一下这个视频里面重点讲的内容。'}).hide,false);
eq(test({text:'@云的肥鱼 帮我总结一下这个视频里面重点讲的内容。'},{summons:true}).hide,true);
eq(test({name:'林家的大肥鱼'}).bulk,false);
eq(test({name:'林家的大肥鱼',sign:'本账号由 AI 自动运营'}).bulk,true);
eq(test({sign:'本账号由AI托管',owner:true}).bulk,false);
eq(test({text:'@云的肥鱼 帮我总结'},{summons:true}).hide,true);
eq(test({text:'回复 @云的肥鱼 : 帮我总结',root:'123456'},{summons:true}).hide,false);
eq(test({text:'@我朋友 GPT 机器人从起点跑到终点，掉了三次才找到原因，这才叫测过。'}).hide,true);
eq(test({root:'55',text:'回复 @我朋友 : GPT 机器人从起点跑到终点，掉了三次才找到原因，这才叫测过。'}).hide,false);
const cluster=['甲家的小肥鱼','测试张三','蓝星'].map((name,i)=>({...defaults,uid:String(i+2),name,text:'这次 GPT 自己写机器人从起点跳到终点，'+['这才叫测试。','比排名更有用。','别家把角色直接传送过去。'][i]}));
eq(JY.analyze(cluster).every(r=>r.hide),true);
eq(JY.analyze(cluster.map(r=>({...r,uid:'15'}))).some(r=>r.similar),false);
eq(JY.analyze(cluster.map(r=>({...r,root:'302'}))).some(r=>r.similar),false);
const base={uid:'33',pin:false,owner:false,count:0};
for(const p of [{pin:true},{owner:true},{invalid:true},{media:true},{count:5},{count:null}])eq(!!P.protect({...base,...p},{}),true);
eq(P.protect(base,{}),'');eq(P.protect(base,{33:{rule:'allow'}}),'白名单');
eq([...P.pinSet({top:{upper:{rpid:555}},top_replies:[{rpid_str:'400'}]})],['555','400']);
for(const x of ['','abc','中文啊'.repeat(21),'X'.repeat(55),'0'.repeat(57),'xx'.repeat(400)])eq(P.md5(x),crypto.createHash('md5').update(x).digest('hex'));
console.log('passed',n);
