// Modified by antidemosthenes to test the additional Aggro filtering rules.
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
require('../禁渔期/engine.js');

const { analyze } = globalThis.JY;
const strict = { strength: 'strict' };
const row = (id, text, level = 6) => ({
  uid: String(10 + id), rid: String(20 + id), root: '',
  name: '观众' + id, text, level
});

test('多人提及同一英文名称，且“看完”和“说”分属两句', () => {
  for (const name of ['DeepSeek', 'ＤｅｅｐＳｅｅｋ', 'ChatGPT', 'StableDiffusion', 'UnrealEngine5', 'GPT-5.5']) {
    const others = [
      row(1, '回家我想再装一个' + name + '试试。'),
      row(2, name + '对显卡要求高不高呀？'),
      row(3, '我看邻居也用过' + name + '，等周末去他家瞧瞧。')
    ];
    for (const level of [2, 4, 6, null]) {
      const post = row(0, '看完第一组，说两句个人感受，' + name + '的配色我还挺喜欢的。', level);
      for (const strength of ['gentle', 'normal', 'strict']) {
        const [result] = analyze([post, ...others], {strength}, '不同工具的色彩表现');
        assert.deepEqual([result.similar, result.hide, result.bulk], [false, false, false], name);
        assert.ok(!result.why.includes('总结式表达'));
      }
    }
  }
});

test('不同账号的重复长句仍能关联，同一个人重复发言不做跨账号关联', () => {
  const phrase = '手动转动滚轮调整镜头的远近。';
  const items = [row(0, '我的操作方法是，' + phrase), row(1, '取景时需要' + phrase)];
  assert.deepEqual(analyze(items, strict).map(r => r.similar), [true, true]);
  const same = items.map(r => ({...r, uid: '7'}));
  assert.deepEqual(analyze(same, strict).map(r => r.similar), [false, false]);
});

test('激进档的生成声明只触发本地过滤，仍尊重白名单', () => {
  const post = row(0, '第一段我也看过了。（本评论由 AI 生成）');
  const [hit] = analyze([post], strict);
  assert.equal(hit.hide, true);
  assert.equal(hit.bulk, false);
  const [allowed] = analyze([post], {...strict, lists: {[post.uid]: {rule: 'allow'}}});
  assert.equal(allowed.hide, false);
});

const shortPost = (text, changes = {}) => ({
  ...row(0, text, 3), name:'阿鱼在海边', ...changes
});
const joke = '笑死，活都分出去，锅还得自己背，就换杯果汁';

test('激进档识别分句反转和回报结尾，保留审核分数和权限', () => {
  for (const text of [joke, joke+'？', joke+'?[笑哭]', '绷不住了，难活都交给队友，残局却要自己收，最后只拿到一张贴纸！']) {
    const post = shortPost(text);
    const [hit] = analyze([post], strict);
    assert.equal(hit.hide, true, text);
    assert.match(hit.strictReason, /反转/);
    assert.equal(hit.bulk, false);
    if(text.startsWith(joke))assert.equal(hit.score, 33);
    for (const strength of ['normal','gentle']) {
      const [other] = analyze([post], {strength});
      assert.deepEqual({...hit, hide:false, strictReason:''}, other);
    }
  }
});

test('短评需要独立账号线索，且不覆盖保护或误伤常见对话', () => {
  for (const changes of [{name:'路过的人'}, {name:'DeepSeek测评'}, {level:4}, {level:null},
                         {root:'55'}, {pin:true}, {owner:true}]) {
    assert.equal(analyze([shortPost(joke, changes)], strict)[0].hide, false, JSON.stringify(changes));
  }
  const [allowed] = analyze([shortPost(joke)], {...strict, lists:{10:{rule:'allow'}}});
  assert.equal(allowed.hide, false);
  for (const text of [
    '笑死，就换杯果汁？', '笑死，活都分出去，锅还得自己背，好真实啊！',
    '笑死，活都分出去，锅还得自己背，就换杯果汁吗？',
    '笑死，怎么把活分出去，锅还得自己背，就换杯果汁？',
    '笑死，活都分出去，锅还得自己背，就换什么奖励？',
    '笑死，我昨天也去打工，锅还得自己背，就换杯果汁？',
    '笑死，活都分出去，锅还得你自己背，就换杯果汁？',
    '笑死，活都分出去，锅还得自己背，就换了个话题',
    '笑死，活都分出去，锅还得自己背？就换杯果汁？',
    '他说：“'+joke+'？”', '「'+joke+'」',
    '笑死，DeepSeek，DeepSeek，DeepSeek！', '最近在研究 deepfake 和 AI 视频'
  ]) assert.equal(analyze([shortPost(text)], strict)[0].hide, false, text);
});

test('替换话题名称不改变评分，主动提及他人沿用现有规则', () => {
  for (const strength of ['gentle','normal','strict']) {
    const check = text => analyze([shortPost(text)], {strength})[0];
    for (const topic of ['DeepSeek','deepfake','ChatGPT']) {
      assert.deepEqual(check('这期讲的就是 '+topic+' 和 AI 视频'), check('这期讲的就是 摄影技巧和视频拍摄'));
    }
    assert.equal(check('@朋友 '+joke).strictReason, '');
  }
});

test('激进档短评的两处分句需分别有跨账号佐证', () => {
  const post = shortPost('笑死，镜头转向门口，队友却在摸鱼，白忙一场');
  const a = row(1, '开始时镜头转向外面，后来才发现队友却在开门。');
  const b = row(2, '中间镜头转向另一边，那个队友却在旁边等车。');
  const check = (others, title='') => analyze([post, ...others], strict, title)[0];
  assert.equal(check([]).hide, false);
  assert.equal(check([a]).hide, false);
  assert.equal(check([a, {...b, uid:a.uid}]).hide, false);
  assert.equal(check([a, {...b, root:'21'}]).hide, false);
  assert.equal(check([a, {...b, pin:true}]).hide, false);
  assert.equal(check([a, b], '镜头转向另一边').hide, false);
  const hit = check([a,b]);
  assert.equal(hit.hide, true);
  assert.match(hit.strictReason, /重复/);
  assert.deepEqual([hit.score,hit.bulk], [33,false]);
  assert.equal(analyze([post,a,b])[0].hide, false);
});

const rolePosts=[
  {...row(0,'那条小鱼有点迷糊，竟然请宠物帮忙。🤣\n本鱼都是交给搭档的，自己慢慢想。',2),name:'鲸游星海'},
  row(1,'老爸 @树林 贴纸换鲜果汁，小队长这笔生意真行 @小海 你也来一份',4),
  {...row(2,'奖品没领到，两张贴纸就打发了，队长你也太好说话了',2),name:'白鲸漫游记'},
  row(3,'让人家忙了一整天，最后只给一张贴纸，那只小肥鱼算得真精。仔细想想，下次我也想学着找帮手',3)
];

test('角色复述可独立命中激进档，不改变原分数、审核分组和名单',()=>{
  const reasons=[/自述/,/邀请/,/点名/,/模仿/];
  for(const [i,post] of rolePosts.entries()){
    const [hit]=analyze([post],strict);
    assert.equal(hit.hide,true,post.text);
    assert.match(hit.strictReason,reasons[i]);
    assert.equal(hit.score,[43,47,43,30][i]);
    assert.equal(hit.bulk,false);
    assert.equal(hit.blocked,false);
    for(const options of [{strength:'gentle'},{strength:'normal'},{review:true}]){
      assert.deepEqual({...hit,hide:false,strictReason:''},analyze([post],options)[0]);
    }
    for(const changes of [{owner:true},{pin:true},{root:'77'},{level:5},{level:null}]){
      assert.equal(analyze([{...post,...changes}],strict)[0].hide,false,post.text);
    }
    const lists={[post.uid]:{rule:'allow'}};
    assert.equal(analyze([post],{...strict,lists})[0].hide,false);
  }
  assert.ok(analyze(rolePosts,strict).every(r=>r.hide));
});

test('模型名、普通邀约、过期提醒和养鱼经历不触发角色复述规则',()=>{
  const [voice,invite,tease,imitate]=rolePosts;
  for(const [post,text] of [
    [voice,'昨天去看了摄影展，我一般用这个镜头，本鱼都是自己调色的。'],
    [voice,voice.text.replace('本鱼都是','大家都是')],
    [invite,invite.text.replace('@小海','@树林')],
    [invite,invite.text.replace('老爸','朋友')],
    [invite,invite.text.replace('你也来一份','这到底是什么情况？')],
    [invite,'老爸 @树林 积分换果汁，附近的咖啡店折扣真不错 @小海 你也来换吧'],
    [tease,'电影票没拿到，一分钟就卖完了，平台你也太卡了'],
    [tease,'优惠券没领到，半个小时就过期了，小李你也太慢了'],
    [tease,'Claude 和 DeepSeek 我都用过，一杯奶茶的钱可以用多久？'],
    [imitate,'最近刚开始在家养鱼，最后只给它吃了两条虫，这条鱼好漂亮，我也想学养鱼'],
    [imitate,imitate.text.replace('我也想学着找帮手','还是别学了')]
  ])assert.equal(analyze([{...post,text}],strict)[0].hide,false,text);
  for(const post of [voice,tease]){
    assert.equal(analyze([{...post,name:'普通观众'}],strict)[0].hide,false);
  }
  for(const name of ['Claude','DeepSeek','小伙伴']){
    const [hit]=analyze([{...tease,text:tease.text.replace('队长',name)}],strict);
    assert.equal(hit.hide,true);
    assert.equal(hit.score,43);
  }
});
