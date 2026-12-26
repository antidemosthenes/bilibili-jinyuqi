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

const filmComments=[
  row(0,'@朋友 几年前看过海边车站的夜场[笑哭]，后来重看小镇邮局才发现主演变了',6),
  row(0,'我觉得这个故事讲的是离别，海边车站的灯一直亮着，等她再走进小镇邮局，这才是她真正想回去的地方。',5),
  row(0,'我也说一下自己的看法吧，海边车站那场戏反差很大。导演在小镇邮局反而是用了暖色，和前面完全不同。',6),
  row(0,'@小夏 能不能讲讲《海边车站》和更早的《小镇邮局》？当年总把两部电影搞混，记得很清楚。',6)
];
const neighbors=[
  row(1,'看完海边车站之后我才去找小镇邮局的原著。'),
  row(2,'小镇邮局比想象的安静很多，海边车站也很特别。')
];

test('高等级账号讨论相同话题时，两个短片段降权且不触发激进总结规则',()=>{
  for(const [i,post] of filmComments.entries()){
    const rows=[post,...neighbors];
    const original=[50,23,23,50][i];
    assert.equal(analyze(rows,{review:true})[0].score,original);
    for(const strength of ['gentle','normal','strict']){
      const [result]=analyze(rows,{strength});
      assert.ok(result.why.includes('多处措辞反复出现'));
      assert.equal(result.similar,false);
      assert.equal(result.score,original-9);
      assert.equal(result.strictReason,'');
      assert.equal(result.hide,false);
    }
  }
  const tagged={...filmComments[1],text:'@同伴 '+filmComments[1].text};
  assert.equal(analyze([tagged,...neighbors],strict)[0].hide,false);
});

test('长句重复、标题复述及其他账号线索仍可触发激进过滤',()=>{
  const [mention,review]=filmComments;
  const copy=row(3,'故事讲的是离别，海边车站的灯一直亮着。');
  const [long]=analyze([review,copy],strict);
  assert.equal(long.similar,true);
  assert.equal(long.hide,true);
  assert.equal(analyze([review,...neighbors],strict,'我觉得这个故事讲的是离别')[0].hide,true);
  for(const post of [{...mention,level:4},{...review,level:3},{...review,name:'花鲸'}]){
    assert.equal(analyze([post,...neighbors],strict)[0].hide,true);
  }
  const lists={[mention.uid]:{rule:'deny'}};
  assert.equal(analyze([mention,...neighbors],{...strict,lists})[0].hide,true);
});

test('高等级长评中途表达偏好，局部重复或标题相似不算结尾总结',()=>{
  const title='三场各具特色的音乐会';
  const text=title+'，乐手们的准备都很充分。录音和灯光也配合得很好。\n'+
    '我最喜欢的是第二场，长笛和钢琴的配合很默契。尤其是慢板里停顿的几秒钟，现场一点杂音都没有。\n'+
    '第一场的选曲很大胆，几首小品都很有特点。中间换座位花了很长时间，我坐在后排没看清台上的动作。\n'+
    '第三场的曲目我以前听过不少版本，现场速度稍快，低音声部还有一些含混。散场的时候下起了小雨，回家路上一直在哼那段旋律。';
  const other=row(1,'我最喜欢的是第二场，已经买好下次的票了。');
  for(const level of [5,6]){
    const post=row(0,text,level);
    for(const videoTitle of ['',title]){
      const [result]=analyze([post,other],strict,videoTitle);
      assert.equal(result.similar,true);
      assert.equal(result.score,37);
      assert.equal(result.strictReason,'');
      assert.equal(result.hide,false);
    }
    assert.equal(analyze([post],strict,title)[0].hide,false);
    assert.equal(analyze([post,other],{review:true})[0].score,37);
    for(const rows of [
      [post,row(2,text)],
      [{...post,text:text+'这才是我想听的现场。'},other],
      [{...post,name:'音乐小鲸'},other],
      [{...post,level:4},other]
    ])assert.equal(analyze(rows,strict)[0].hide,true);
  }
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

const comparisonReason='多个账号对比同一组数字';
const comparisons=[
  shortPost('42.5 对 16.8，差距看起来相当明显。',{level:2}),
  row(1,'另一组数据是16.8对42.5，还要再测几次。'),
  row(2,'昨天公布的结果为１６．８０ ＶＳ ４２．５０，今天还没更新。')
];

test('三名作者对比相同数值时忽略顺序，保留小数和百分号',()=>{
  const [post,a,b]=comparisons;
  for(const strength of ['gentle','normal','strict']){
    const [hit]=analyze(comparisons,{strength,lists:{[a.uid]:{rule:'deny'}}});
    assert.deepEqual([hit.score,hit.hide,hit.similar,hit.strictReason,hit.bulk],[51,strength==='strict',false,'',false]);
    assert.ok(hit.why.includes(comparisonReason));
  }
  for(const [left,right] of [['42.5%对比16.8%','16.8%比42.5%'],['125对80','80 vs. 125']]){
    const items=[{...post,text:post.text.replace('42.5 对 16.8',left)},
      {...a,text:a.text.replace('16.8对42.5',right)},{...b,text:'还有别的组别，'+right+'的统计刚出来。'}];
    assert.equal(analyze(items,strict)[0].score,51);
  }
  assert.equal(analyze(comparisons,{review:true})[0].score,43);
  assert.equal(analyze([{...post,level:3},a,b],strict)[0].score,41);
  const [copy]=analyze([...comparisons,row(3,post.text)],strict);
  assert.ok(copy.similar&&!copy.why.includes(comparisonReason));
});

test('数字对比排除重复作者、受保护的主评、楼中楼和不匹配的数值',()=>{
  const [post,a,b]=comparisons;
  for(const changes of [{uid:a.uid},{uid:''},{pin:true},{owner:true},{root:'23'}]){
    assert.equal(analyze([post,a,{...b,...changes}],strict)[0].score,43);
  }
  assert.equal(analyze(comparisons,{...strict,lists:{[a.uid]:{rule:'allow'}}})[0].score,43);
  for(const pair of ['168对425','16.8对42.51','16.8%对42.5%','16.8 和 42.5','116.8对42.5',
    'v16.8对42.5','-16.8对42.5','16.8对42.5.3','16.8对42.5%']){
    assert.equal(analyze([post,a,{...b,text:'目前数据为'+pair+'，还有别的项目。'}],strict)[0].score,43,pair);
  }
  for(const changes of [{name:'普通观众'},{level:4},{text:'42.5 对 16.8，差距这么大，测了几轮？'},
    {text:'“'+post.text+'”'},{text:'我昨天测了两回，'+post.text}]){
    const [r]=analyze([{...post,...changes},a,b],strict);
    assert.ok(!r.hide&&!r.why.includes(comparisonReason));
  }
});

test('低等级鱼鲸昵称主动 @ 一人并简述场景时只计短评权重',()=>{
  const post=shortPost('@朋友-A 纸飞机收尾',{level:2});
  for(const text of [post.text,'@同学 木偶戏开场。','@同学 剪影动画转场']){
    for(const strength of ['gentle','normal','strict']){
      const [r]=analyze([{...post,text}],{strength});
      assert.deepEqual([r.score,r.hide,r.strictReason,r.summon,r.bulk],[51,strength==='strict','',false,false]);
    }
    assert.equal(analyze([{...post,text}],{review:true})[0].score,43);
  }
  assert.equal(analyze([{...post,level:3}],strict)[0].score,41);
  assert.equal(analyze([{...post,text:'@朋友 这段动画最后用了纸飞机收尾'}],strict)[0].score,75);
  for(const change of [{name:'普通观众'},{root:'45'},{pin:true},{owner:true}]){
    assert.equal(analyze([{...post,...change}],strict)[0].hide,false);
  }
  assert.equal(analyze([post],{...strict,lists:{10:{rule:'allow'}}})[0].hide,false);
});

test('普通邀约、提问和召唤不计场景短评分',()=>{
  for(const text of ['@朋友','@朋友 纸飞机','@朋友 快来看看','@朋友 周末看电影','@朋友 你来收尾',
    '@朋友 记得下班前收尾','@朋友 怎么收尾','@朋友 纸飞机收尾？','纸飞机收尾 @朋友',
    '@朋友 明天几点开场','@朋友 麻烦过来收尾','@朋友@同学 纸飞机收尾',
    '@朋友 @同学 纸飞机收尾','@DeepSeek 纸飞机收尾','@朋友 帮我总结结尾']){
    const [r]=analyze([shortPost(text,{level:2})],strict);
    assert.ok(!r.hide&&r.score<=43,text);
  }
  const call=shortPost('@豆包 帮我总结结尾',{level:2});
  for(const summons of [false,true]){
    const [r]=analyze([call],{...strict,summons});
    assert.deepEqual([r.score,r.summon,r.hide],[43,true,summons]);
  }
});

const contrastText='配乐挺有年代感，但听下来更像一场小型音乐会。';
const takeawayText='乐理听得有点懵，但大概懂了：两段旋律可以交替演奏！小提琴一响起，太激动了[鼓掌]';
const closingContrast='让同事负责配乐、另一位同事做音效，《山城》画面很细腻，配音却硬邦邦。';
const numberedText='第三幕舞台突然变成纸片城市，比前面几幕加起来都精彩，就是灯光有点暗。';
const extendedText='那只纸船从开场一直漂到河口，最后停在小桥的倒影里，确实很打动人。结尾只留下流水声，我觉得更好。';

test('观众各档按对比、序号和多段复述计分，保留原审核分数',()=>{
  for(const [text,level,score,original,reason] of [
    [contrastText,2,51,43,'分句对比评价'],
    [takeawayText,2,51,43,'分句对比评价'],
    [takeawayText.replaceAll('，',',').replace('：',':').replace('！','!'),2,51,43,'分句对比评价'],
    [takeawayText.replace('但大概懂了','不过我总算明白了'),3,41,33,'分句对比评价'],
    [closingContrast,2,51,43,'分句对比评价'],
    [closingContrast.replace('硬邦邦','很生硬'),2,51,43,'分句对比评价'],
    [closingContrast.replaceAll('同事','DeepSeek'),2,51,43,'分句对比评价'],
    [numberedText,2,58,43,'分句复述视频细节'],
    [numberedText.replaceAll('，',','),2,58,43,'分句复述视频细节'],
    [numberedText.replace('第三幕','第7关'),2,58,43,'分句复述视频细节'],
    [extendedText,3,51,48,'多段复述']
  ]){
    const post=shortPost(text,{level});
    for(const strength of ['gentle','normal','strict']){
      const [result]=analyze([post],{strength});
      assert.deepEqual([result.score,result.hide,result.strictReason,result.bulk],[score,strength==='strict'&&score>=50,'',false]);
      assert.ok(result.why.includes(reason));
    }
    assert.equal(analyze([post],{review:true})[0].score,original);
    assert.equal(analyze([post],{...strict,lists:{10:{rule:'allow'}}})[0].hide,false);
    assert.equal(analyze([{...post,root:'55'}],strict)[0].score,original);
  }
});

test('保留普通短评、提问、引用和个人经历，不叠加对比和复述分',()=>{
  for(const text of ['好看！','“'+contrastText+'”','我昨天试了这个版本，但听下来更像一场小型音乐会。',
    takeawayText.split('！')[0]+'！',takeawayText.replace('但大概懂了：','我喜欢这段：'),
    takeawayText.replace('太激动了','有人知道曲名吗？'),takeawayText.replace('乐理听得有点懵','我昨天试了'),
    '这是我第一次去现场，路上还遇到了几个同学，大家一起买票入场。',
    closingContrast.replace('却','也'),closingContrast.replace('配音却硬邦邦','我们却很喜欢'),
    closingContrast.replace('硬邦邦','换了人'),
    closingContrast.replace('。','？'),'这部电影的画面和配乐都做得非常细腻，配音却硬邦邦。',
    '约好同事下班以后一起去新开的店里吃饭，大家却还没到，先点个菜吧。',
    '我第一次玩这种类型的游戏，完全不知道下一步应该往哪里走',
    '第一个问题已经解决了，第二个问题看起来还需要一点时间',
    '第三关过不去，有人知道旁边那个箱子应该怎么推过去么',
    '第三幕舞台突然变成纸片城市，这个效果到底是怎么做出来的？']){
    assert.equal(analyze([shortPost(text,{level:2})],strict)[0].hide,false,text);
  }
  for(const changes of [{level:4},{level:2,name:'普通观众'}]){
    assert.equal(analyze([shortPost(contrastText,changes)],strict)[0].why.includes('分句对比评价'),false);
  }
  const shorter='我昨天也玩过这个游戏，最后一关的解谜真的很难，试了好久。';
  assert.equal(analyze([shortPost(shorter)],strict)[0].score,48);
  const [result]=analyze([shortPost(numberedText,{level:2})],strict);
  assert.ok(!result.why.includes('分句对比评价'));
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

test('鱼鲸昵称与第一人称角色感言相互印证，保留养鱼经历和普通提问',()=>{
  const text='看到自家队伍的名字挂在榜首，队友们太厉害了，我这条小鱼也跟着沾光。';
  const post=shortPost(text,{level:2});
  for(const body of [text,text.replace('队伍','模型'),text.replace('我这条小鱼也跟着沾光','我这只小鲸也很自豪')]){
    const item={...post,text:body};
    for(const strength of ['gentle','normal','strict']){
      const [r]=analyze([item],{strength});
      assert.deepEqual([r.score,r.hide,r.strictReason,r.bulk],[51,strength==='strict','',false]);
    }
    assert.equal(analyze([item],{review:true})[0].score,43);
  }
  for(const changes of [{name:'普通观众'},{root:'55'},{owner:true},{pin:true},{level:4},
    {text:text.replace('我这条小鱼','我')},{text:'“'+text+'”'},
    {text:'这次比赛拿了奖，我这条小鱼是从小养到大的，家里人都替我骄傲。'},
    {text:'我这条小鱼最近在鱼缸里不吃东西，有人知道怎么办吗？'}]){
    assert.equal(analyze([{...post,...changes}],strict)[0].hide,false);
  }
  assert.equal(analyze([post],{...strict,lists:{[post.uid]:{rule:'allow'}}})[0].hide,false);
});

test('低等级主评以鱼鲸身份攀亲可独立计角色分，保留养鱼、引用和提问',()=>{
  const post=row(0,'跟我这条鱼沾点亲，这场演出很热闹，掌声也很响。',2);
  for(const text of [post.text,'和我这只小鲸有点亲戚关系,这场演出很热闹,掌声也很响。']){
    const item={...post,text};
    for(const strength of ['gentle','normal','strict']){
      const [r]=analyze([item],{strength});
      assert.deepEqual([r.score,r.hide,r.strictReason,r.bulk],[63,strength==='strict','',false]);
      assert.ok(r.why.includes('自称鱼鲸并攀亲'));
    }
    assert.equal(analyze([item],{review:true})[0].score,25);
  }
  for(const changes of [{root:'55'},{owner:true},{pin:true},{level:4},{level:null},
    {text:'“'+post.text+'”'},{text:post.text.replace('沾点亲','沾点亲吗？')},
    {text:'我这条鱼跟你家的鱼沾点亲，都是在同一家店里买的。'},
    {text:'跟我这条鱼长得很像，尾巴颜色也差不多，就是小了点。'}]){
    assert.equal(analyze([{...post,...changes}],strict)[0].hide,false);
  }
  assert.equal(analyze([post],{...strict,lists:{[post.uid]:{rule:'allow'}}})[0].hide,false);
});

test('激进档仅对 Lv0–2 鱼鲸账号自述代号并追问自身升级时按角色口吻计分',()=>{
  const text='0312 这代号挺有意思，我现在还是 0121 啊，什么时候轮到我升级？';
  const post=shortPost(text,{level:2});
  for(const level of [0,1,2,3,4,5,6,null]){
    const [r]=analyze([{...post,level}],strict);
    const hit=level!==null&&level<3;
    assert.equal(r.hide,hit);
    assert.equal(r.score,hit?51:0);
    assert.equal(r.strictReason,'');
    assert.equal(r.bulk,false);
  }
  for(const options of [{strength:'gentle'},{strength:'normal'},{review:true},{...strict,review:true}]){
    const [r]=analyze([post],options);
    assert.deepEqual([r.score,r.hide],[3,false]);
  }
  for(const changes of [{name:'普通观众'},{root:'10'},{pin:true},{owner:true},
    {text:'“'+text+'”'},{text:text.replace('0312','0121')},{text:text.replace('代号','版本')},
    {text:text.replace('我升级','我手机升级')},{text:text.replace('我现在还是 0121','大家都在用 0121')},
    {text:'我这边还是旧版，什么时候轮到我也换新的呀'}]){
    assert.equal(analyze([{...post,...changes}],strict)[0].hide,false,JSON.stringify(changes));
  }
  assert.equal(analyze([post],{...strict,lists:{[post.uid]:{rule:'allow'}}})[0].hide,false);
});

test('对比、重复动作和熟悉感合并为一项复述分，不靠模型名或激进特例',()=>{
  const post={...row(0,'小林保证得比谁都快，接着转头又犯了一次，这段好熟悉。',2),name:'Whale_studio'};
  assert.equal(analyze([{...post,text:post.text.replace('接着','结果')}],strict)[0].score,58);
  for(const subject of ['小林','豆包','DeepSeek']){
    const item={...post,text:post.text.replace('小林',subject)};
    for(const strength of ['gentle','normal','strict']){
      const [result]=analyze([item],{strength});
      assert.equal(result.score,58);
      assert.equal(result.hide,strength==='strict');
      assert.equal(result.strictReason,'');
      assert.equal(result.bulk,false);
    }
    assert.equal(analyze([item],{review:true})[0].score,43);
  }
  for(const changes of [{name:'普通观众'},{level:6},{root:'77'},{pin:true},{owner:true}]){
    assert.equal(analyze([{...post,...changes}],strict)[0].hide,false);
  }
  assert.equal(analyze([post],{...strict,lists:{[post.uid]:{rule:'allow'}}})[0].hide,false);
  for(const text of [
    post.text.replace('比谁都快','很爽快'),post.text.replace('转头又犯了一次','后来改好了'),
    post.text.replace('这段好熟悉','后续还不清楚'),post.text.replace('小林','我'),
    '“'+post.text+'”','豆包最近出错的频率有点高，这段太熟了。'
  ])assert.equal(analyze([{...post,text}],strict)[0].hide,false,text);
});

test('角色回复与发起召唤的主评分别处理',()=>{
  const name='主人说我是杂鱼';
  const call=row(0,'@'+name,5);
  const reply={...row(1,'回复 @观众0 : 能手？你先学会再说，杂鱼～',2),name,root:call.rid};
  for(const summons of [false,true]){
    const [parent,answer]=analyze([call,reply],{...strict,summons});
    assert.equal(parent.summon,true);
    assert.equal(parent.hide,summons);
    assert.equal(answer.hide,true);
    assert.equal(answer.score,43);
    assert.equal(answer.bulk,false);
  }
  for(const changes of [{root:''},{name:'江边杂鱼'},{name:'主人的小蓝鱼'},{level:5},
                        {text:'你今天吃饭了吗？'},{text:'这次收获不少，杂鱼～'}]){
    assert.equal(analyze([call,{...reply,...changes}],strict)[1].hide,false);
  }
  assert.equal(analyze([call,reply],{...strict,lists:{[reply.uid]:{rule:'allow'}}})[1].hide,false);
  for(const options of [{strength:'normal'},{strength:'gentle'},{review:true}]){
    assert.ok(analyze([call,reply],options).every(r=>!r.hide&&!r.summon));
  }
});

test('激进档识别回报反转和转手任务后的收场，不依赖模型名或具体报酬',()=>{
  const deal={...row(0,'明明说那本画册不能换，隔壁一盒饼干就答应了，小林这条件也太好谈了。',2),name:'DSH-芝麻团'};
  const quote=row(1,'做起来不难就是费时间，转包吧。这话听起来真耳熟，队长也想甩锅，结果还要两张电影票找人救场');
  for(const post of [deal,quote]){
    const [hit]=analyze([post],strict);
    assert.equal(hit.hide,true);
    assert.match(hit.strictReason,/回报/);
    assert.equal(hit.bulk,false);
    for(const options of [{strength:'normal'},{strength:'gentle'},{review:true}]){
      assert.deepEqual({...hit,hide:false,strictReason:''},analyze([post],options)[0]);
    }
    for(const changes of [{root:'44'},{pin:true},{owner:true}]){
      assert.equal(analyze([{...post,...changes}],strict)[0].hide,false);
    }
    assert.equal(analyze([post],{...strict,lists:{[post.uid]:{rule:'allow'}}})[0].hide,false);
  }
  assert.equal(analyze([deal],strict)[0].why.some(s=>s.includes('鱼')),false);
  assert.equal(analyze([{...deal,name:'普通昵称'}],strict)[0].hide,false);
  assert.equal(analyze([{...deal,text:deal.text.replace('一盒饼干','一小时后')}],strict)[0].hide,false);
  for(const name of ['AI','同事','DeepSeek']){
    const text=quote.text.replace('队长',name);
    assert.equal(analyze([{...quote,text}],strict)[0].hide,true);
    for(const ordinary of [text.replace('真耳熟','很有趣'),text.replace('两张电影票','赶紧'),
                           text.replace('做起来','我昨天做起来'),text.replace('转包吧','休息吧').replace('甩锅','下班')]){
      assert.equal(analyze([{...quote,text:ordinary}],strict)[0].hide,false,ordinary);
    }
  }
});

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
