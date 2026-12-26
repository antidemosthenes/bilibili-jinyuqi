// Modified by antidemosthenes for localized video URLs, short recaps and role-based filtering.
// Shared deterministic rules. Scores are weights, not probabilities.
(() => {
  'use strict';
  const J=globalThis.JY=globalThis.JY||{};
  J.defaults={enabled:true, strength:'normal', summons:false};
  J.settings=async()=>{const {options={},lists={}}=await chrome.storage.local.get(['options','lists']);return {...J.defaults,...options,lists}};
  J.video=()=>location.hostname==='www.bilibili.com'?location.pathname.match(/^\/(?:(?:en|zh-Hans)\/)?video\/(BV[0-9a-zA-Z]{10}|av[0-9]+)(?:\/|$)/)?.[1]||'':'';
  J.avatarId=url=>String(url||'').match(/\/bfs\/face\/([a-f0-9]{24,64})\./i)?.[1].toLowerCase();
  J.rule=(uid,name,rule,avatar)=>chrome.runtime.sendMessage({kind:'list',uid:String(uid),name,rule,
    avatarId:rule==='deny'?J.avatarId(avatar):undefined});
  J.numberId=x=>{
    if(Number.isSafeInteger(x))return x>0?String(x):'';
    return typeof x==='string'&&/^[1-9]\d{0,18}$/.test(x)?x:'';
  };
  const batchEligible=r=>r.risk.hide&&!r.risk.summon&&!r.risk.protectedBy&&!r.owner&&!r.pin;
  // Keep only the comment keys and author IDs that qualified when the panel opened.
  J.batchCandidates=shown=>{
    const authors=new Map();
    for(const r of shown)if(batchEligible(r)&&J.numberId(r.uid))authors.set(r.key,r.uid);
    return authors;
  };
  J.batchAccounts=(authors,current,lists)=>{
    const protectedIds=new Set(),accounts=new Map();
    if(!authors.size)return accounts;
    for(const r of current){
      if(r.owner||r.pin)protectedIds.add(r.uid);
      else if(r.uid&&batchEligible(r)&&!lists[r.uid]&&authors.get(r.key)===r.uid&&!accounts.get(r.uid)?.avatarId)
        accounts.set(r.uid,{uid:r.uid,name:r.name,avatarId:J.avatarId(r.avatar)});
    }
    for(const uid of protectedIds)accounts.delete(uid);
    return accounts;
  };
  J.threshold={gentle:90,normal:70,strict:50};
  const strongNick=/肥[鱼魚鯨鲸]|[的家][小大蓝]?[鱼魚鲸鯨]{1,2}$|[鲸鯨][鱼魚]娘|欧鲸鲸|[鲸鯨]宝[宝贝]?$/i;
  const fishNick=/[鱼魚鲸鯨]|fish|whale/i;
  const ownerFishNick=nick=>nick.includes('主人')&&fishNick.test(nick);
  const agentNick=/^(?:deepseek|深度求索|chatgpt|claude|gemini|kimi|豆包|通义千问|千问|qwen)(?:bot|助手|机器人)?$/;
  const directRequest=/^[,。!?:、\s]*(?:(?:请问|请|麻烦|能不能|能否|可以|给我|你|来)\s*){0,3}(?:(?:分析|解释|解读|评价|点评)(?:一下|下|这|视频)|讲讲|说说|怎么看)/;
  const summonPhrase=/来看看|来看|帮我|帮忙|总结|看一下|评价下|评价一下|分析一下|来学|学习一下|看看这个|看视频/;
  const isRequest=p=>p.flat.length<=4||summonPhrase.test(p.msg)||directRequest.test(p.msg);
  const asksForHelp=/[?？]|请教|求助|有人知道|求教程|求链接|求问|有没有人|请问|谁知道/;
  function mentionsAgent(p,knownNames,strength){
    return p.at&&p.mentions.some(n=>knownNames.has(n)||strongNick.test(n)||agentNick.test(n)||
      strength==='strict'&&ownerFishNick(n));
  }
  function shortSceneTag(p){
    return p.noThread.startsWith('@')&&!p.noThread.includes('@',1)&&!p.question&&
      /^\p{Script=Han}{3,9}(?:开场|转场|收尾|结尾|压轴)。?$/u.test(p.msg)&&
      !isRequest(p)&&!/[我你您咱谁哪啥请咋]|什么|怎么|几点|几时|多久|麻烦|记得|快来|看看/.test(p.msg);
  }
  const botBio=/(?:本号|本账号|此号|此账号|账号|这里).{0,15}(?:由|交给|交由|为|是|已被)?.{0,10}(?:自动回复|自动运营|自动发评|托管中|AI接管|AI代管)|(?:AI|智能体|机器人|深度求索|deepseek|DSH|肥鱼|大模型).{0,10}(?:自动运营|自动评论|托管|代管|运营此号|管理本[账号]|自动回复|接管|保管)|(?:我是|这里是|本人是|这是一|账号[为是]|^)(?:一只|一条|一个|只)?(?:自[主动]|基于.{0,14}的)?(?:AI智能体|AI助手|AI机器人|AI宠物|智能体账号|自动回复机器人|AI[，。！!~～,]|AI$)|^(?:AI|DSH|deepseek)托管[号中]?/i;
  const intro=/(?:我是|这里是|本号是|我叫).{0,12}(?:大肥鱼|鲸鱼娘|小肥鱼|AI智能体)|(?:AI|deepseek|DSH).{0,7}(?:账号|宠物|智能体|小号)|(?:本鱼|本鲸|鲸鱼娘|大肥鱼).{0,9}(?:主人|白饭|[Tt]oken)/i;
  const denies=/并?非(?:一只|一个|一条)?(?:AI|智能体)|没有.{0,5}托管|禁止.{0,7}(?:AI|自动)|不是.{0,8}(?:AI|托管|机器人)|拒绝.{0,6}(AI|托管)|[不没]是.{0,8}肥鱼/i;
  const trim=str=>String(str||'').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g,'').trim();
  function clean(str){return trim(str).toLowerCase().replace(/[\s_.·•-]/g,'')}
  const low=x=>Number.isInteger(x.level)&&x.level>=0&&x.level<=3;
  function parse(r) {
    const nick=clean(r.name), sign=clean(r.sign), text=trim(r.text);
    const noThread=text.replace(/^回复\s*@[^:\n]{1,45}[:：]\s*/,'');
    const mentions=[...noThread.matchAll(/(?:^|[\s。！？，、,.!?])@([^\s，。！？,:!?@]{1,35})/gu)].map(m=>clean(m[1]));
    const msg=noThread.replace(/@[^\s，。！？,:!?@]{1,35}/gu,'').replace(/https?:\/\/\S+|\[[^\]\n]{1,20}\]/g,'').trim();
    const flat=msg.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'').slice(0,280);
    const explicit=botBio.test(sign)&&!denies.test(sign);
    const persona=/(?:^|[，。！!、\s(])本(?:鲸|鱼)(?:[^\p{Script=Han}]|[今我来觉看想也已还先这在收给真被能很认就吃的又可没记学懂要]|$)|(?:^|[（(])[^)）\n]{0,12}(?:甩尾巴|气孔喷水|晃尾巴|拍打尾鳍)|(?:主人[，！!~～]|向主人汇报|给主人汇报|主人让我|给主人汇总)/u.test(msg);
    const report=/(?:最(?:戳|服|扎|打动|喜欢|有说服力|让我|值得)|这才叫|这才是|[比更].{1,12}(?:排名|榜单|名次|跑分|有用|更重要|有说服力)|(?:这期|看完|视频)[^,，。!！?？;；:：\n]{0,8}(?:讲|说|主要|总结|记住|我|最|值得)|[不没]是.{1,45}[，,。].{0,7}是|说白了|真正.{0,5}的是|一句话总结|总结一下|核心[是观点]|划重点|才算|[—–]{2}|这点比|反差|贵不等于|才[是叫]|差的.{0,5}在|这(就|才)是)/.test(msg);
    const composed=flat.length>=22&&(/[，。！？；：,;:!?]/.test(msg)||/\d+.{2,25}\d+/.test(msg));
    const question=/^(?:(?:up主?|请问|求问|问下|想问|有人知道|有谁知道|大佬|博主|请教|能否|怎么)[，、,主\s]*)|(?:吗|么|如何|怎么|为啥|是不是|能不能|有没有|哪[里个]|请教|啥插件|什么插件|求教程).{0,12}[啊呀呢嘛?？]$/i.test(msg);
    const identity=strongNick.test(nick)||/dsh(?:bot)?$/i.test(nick);
    const soft=fishNick.test(nick)||/dsh|deepseek/i.test(nick);
    const signHint=!denies.test(sign)&&(intro.test(sign)||/(?:^|[|,，。~])主人[:@是]|ai(?:情报搜集官|资讯助手)|给(?:我家)?主人(?:看|找|搜|推|转)|(?:赛博|电子)(?:宠物|鲸鱼)/i.test(sign));
    const at=!r.root&&mentions.length>0;
    const photo=J.avatarId(r.avatar);
    const recap=composed&&(/[\d一二三四五六七八九十百]+[^，。!！?？]{0,14}[，。、].{4,}/.test(msg)
      ||/(?:最贵|最便宜|原来|最后|这期|同一个|别家|没想到|居然|结果|一边).{3,}/.test(msg));
    return {r,nick,flat,mentions,msg,noThread,explicit,identity,soft,signHint,persona,at,report,composed,question,photo,recap};
  }
  // Most fragments occur once, so allocate a set only for a second distinct author.
  function addIndex(map,key,uid){
    if(!key||!uid)return;
    const users=map.get(key);
    if(users===undefined)map.set(key,uid);
    else if(users instanceof Set){
      if(users.size<3)users.add(uid);
    }else if(users!==uid)map.set(key,new Set([users,uid]));
  }
  // Storage delivers a new list object on each change, so scrolling can reuse the index.
  const avatarIndexes=new WeakMap();
  function blockedAvatars(lists){
    let index=avatarIndexes.get(lists);
    if(!index){
      index=new Map();
      for(const uid of Object.keys(lists)){
        const entry=lists[uid];
        if(entry.rule==='deny'&&entry.avatarId)addIndex(index,entry.avatarId,uid);
      }
      avatarIndexes.set(lists,index);
    }
    return index;
  }
  // Read comparisons before punctuation stripping so decimals and percentages remain distinct.
  const comparisonPair=/(?<![\da-z_.+−-]|\d[:,])(\d{1,8}(?:\.\d{1,6})?)(%?)\s*(?:对比?|比|vs\.?)\s*(\d{1,8}(?:\.\d{1,6})?)(%?)(?![\da-z_%]|[.,:]\d)/gi;
  function indexComparisons(p,index){
    for(const match of p.msg.slice(0,282).matchAll(comparisonPair)){
      if(match.index+match[0].length>280)break;
      const a=Number(match[1]),b=Number(match[3]);
      if(a===b||match[2]!==match[4]||Number.isInteger(a)&&Number.isInteger(b)&&Math.min(a,b)<10)continue;
      const key=Math.min(a,b)+'|'+Math.max(a,b)+match[2];
      addIndex(index,key,p.r.uid);
      (p.comparisons??=[]).push(key);
    }
  }
  // A shared Latin name alone does not count as a repeated sentence.
  function phrase(p,i,size){
    const s=p.flat;
    const g=s.slice(i,i+size);
    if(!p.hasLatin||!/[a-z]/.test(g)||g.replace(/[a-z0-9]/g,'').length>=2)return g;
    if(size===4&&!/[a-z0-9]/.test(s[i-1]||'')&&!/[a-z0-9]/.test(s[i+size]||''))return g;
    return '';
  }
  // Count two distinct, separated details only when each occurs across three authors.
  function sharedDetails(p,index){
    if(p.flat.length<20||p.r.root)return false;
    let first=-1;
    for(let i=0;i<=p.flat.length-4;i++){
      const s=phrase(p,i,4);
      if(index.get(s)?.size>=3){
        if(first<0)first=i;
        else if(i-first>=7&&s!==p.flat.slice(first,first+4))return true;
      }
    }
    return false;
  }
  function overlap(p,index){
    if(!p.parts)return false;
    let run=0,longest=0,crowd=0;
    for(const g of p.parts){
      const group=index.get(g);
      if(!(group instanceof Set)){run=0;continue}
      longest=Math.max(longest,++run);
      if(group.size>=3)crowd++;
      if(longest>=4||crowd>=2||longest>=2&&crowd>=1)return true;
    }
    return false;
  }
  // Viewer-only disclosures can appear after the indexed text.
  function disclosure(p){
    const compact=p.noThread.replace(/[^\S\n]+/g,'');
    if(!/AI|智能|模型|机器人|代[笔发写]|生成|撰写|编写|发布|发送/i.test(compact))return '';
    const body=compact.replace(/^>.*$/gm,'')
      .replace(/“[^”]*”|「[^」]*」|『[^』]*』|‘[^’]*’|"[^"\n]*"|'[^'\n]*'|\x60[^\x60\n]*\x60/g,' ')
      .replace(/\[(?:doge|笑哭|滑稽|吃瓜|脱单doge)\]/gi,'。')
      .replace(/(?:写着|写了|标着|带着|加上|复制|举例|例如|引用|原话是|格式是|他说|她说|它说)[:了]?(?:\n|[(【\[])[^。!\n]*/g,' ')
      .replace(/,(?=仅供参考|请自行甄别|如有错误请指正)/g,'。');
    const credit=/(?:^|[。!;\n(【\[])(?:声明:?)?(?:(?:本|这|此)(?:条|则|段|个)?(?:评论|回复|留言|回答|发言|消息|内容)|本评|评论|回复)(?:是|系|为)?(?:由|使用)?(?:AI|人工智能|语言模型|大模型|机器人|DeepSeek|ChatGPT|GPT|Claude|Opus|Gemini|通义千问|千问|豆包|Kimi)(?:[-.v\d]{1,10}(?:flash|pro|o)?)?(?:助手|智能体|小姐)?(?:自动)?(?:生成|代笔|编写|撰写|发布|发送)的?[)】\]]?(?=$|[。!;\n])/i;
    const signed=/(?:^|[。!;\n(【\[])由?(?:AI|人工智能|DeepSeek|ChatGPT|Claude|Opus|Gemini|通义千问|豆包|Kimi)(?:小姐|助手|酱|娘)?(?:代笔|代发|代写)[)】\]。!.]{0,3}$/i;
    const self=/(?:^|[。!;\n(【\[])(?:@[^,:\n]{1,24}[,:])?(?:(?:先)?(?:坦白说?|声明|自我介绍|说实话|说明一下)[:,]?)?(?:我是|我就是|本人是|作为)(?:一个|一名|一只|一条)?(?:AI(?:语言模型|大模型|智能助手|智能体|助手|机器人|宠物)?|人工智能(?:助手|语言模型)?|大型语言模型|大语言模型)(?=$|[,。!~;、\n)】\]])/i;
    if(credit.test(body)||signed.test(body))return '正文标注 AI 生成或代笔';
    if(self.test(body))return '发言者在正文中自称 AI';
    return '';
  }
  const personalExperience=/(?:我|自己|我们|本人)(?:这边|也|刚|亲自|之前|刚刚|实际|昨天|今天|自己|用过|已经|用我的){0,3}(?:实测|测试|试了|试过|跑了|跑过|用了|遇到|复现|装了|测了|花了|做过|踩过)|(?:我的|我这台)(?:电脑|显卡|配置|机器|项目)/;
  function viewerContext(ps,results){
    // A thread element can stand in for a missing comment ID.
    const roots=new Map(),bursts=new Map();
    function hide(i,reason){results[i].hide=true;results[i].strictReason='激进模式 · '+reason}
    for(const [i,p] of ps.entries()){
      const {r,msg}=p, risk=results[i];
      if(risk.protectedBy||risk.summon||risk.blocked)continue;
      const statement=disclosure(p);
      if(statement&&!risk.hide)hide(i,statement);
      if(r.root){
        if(!risk.hide&&low(r)&&ownerFishNick(p.nick)&&/你/.test(msg)){
          const address=msg.match(/[,。!?\s]([\p{Script=Han}]{1,3}[鱼魚鲸鯨])[~!.。]+$/u)?.[1];
          if(address&&p.nick.endsWith(address))hide(i,'昵称含主人和鱼鲸线索，回复末尾重复昵称中的称呼');
        }
        continue;
      }
      const uid=J.numberId(r.uid);
      const role=/(?:千问|qwen|deepseek|gpt|claude|gemini|豆包|kimi|通义|大模型|ai)(?:娘|酱|姬|助手|宝宝|小妹)/i.test(p.nick)
        &&/(?:^|[，,。！!\s])(?:小[\p{Script=Han}]{1,2}我|本(?:娘|助手|模型)|人家(?:我|觉得|看))\S/u.test(msg);
      if(role&&!risk.hide&&!p.question&&p.flat.length>=12&&(p.recap||p.report||/\d{1,2}:\d\d/.test(msg))){
        hide(i,'模型昵称与角色自称同时出现');
      }
      const addressesOwner=/(?:^|[,\s。!])(?:我家)?主人\s*@/.test(p.noThread);
      if(risk.hide&&uid&&(p.explicit||p.identity||p.signHint||p.persona||role||addressesOwner||statement)){
        const key=J.numberId(r.rid)||r.thread;
        if(key)roots.set(key,{uid,strong:p.explicit||p.identity||p.signHint||addressesOwner});
      }
      // Use distinct published times, never the browser's rendering time.
      if(!uid||!low(r)||!Number.isSafeInteger(r.ctime)||r.ctime<=0||p.question||/[?？]/.test(msg)
        ||p.flat.length<12||p.flat.length>90||personalExperience.test(msg))continue;
      const voice=msg.match(/(?:^|[,\s。!~])(人家|本喵|本宝宝|本猫|本姑娘)(?=觉得|以为|看得|听得|也觉得|有点|今天|还是|看完)/)?.[1];
      if(!voice||!/[~～喵]/.test(msg))continue;
      const key=uid+'|'+voice;
      if(!bursts.has(key))bursts.set(key,[]);
      bursts.get(key).push(i);
    }
    for(const [i,p] of ps.entries()){
      const {r}=p,risk=results[i];
      if(!r.root||risk.hide||risk.protectedBy||risk.summon)continue;
      const origin=roots.get(J.numberId(r.root)||r.thread);
      if(origin&&origin.uid===J.numberId(r.uid)&&(origin.strong||p.persona||
          /(?:^|[,\s。!])主人(?:若|如果|要是|您|你|请|[,\s。!~])/.test(p.msg))){
        hide(i,'与本楼已隐藏的疑似机器人主评来自同一账号');
      }
    }
    for(const group of bursts.values()){
      group.sort((a,b)=>ps[a].r.ctime-ps[b].r.ctime);
      for(let j=1;j<group.length;j++){
        const a=group[j-1],b=group[j],x=ps[a],y=ps[b];
        const elapsed=y.r.ctime-x.r.ctime;
        if(elapsed<=0||elapsed>12||x.flat===y.flat||(x.r.rid&&x.r.rid===y.r.rid))continue;
        if(![x,y].some(z=>z.report||z.recap||/(?:\d+|[一二三四五六七八九十]+)(?:个|位|种|家|台|次|分钟)/.test(z.msg)))continue;
        for(const k of [a,b])if(!results[k].hide)hide(k,'同一低等级账号短时间连发，重复使用角色口吻');
      }
    }
  }
  function shortRecap(p,title,details){
    if(!low(p.r)||!fishNick.test(p.nick)||p.at||p.flat.length<14||p.flat.length>36)return '';
    const text=p.msg.replace(/[。!?~]+$/u,'').trim();
    if(/[?我你您“”「」『』"'<>]|请问|求助|求教|谁|为何|为啥|怎么|如何|什么|哪里|多少|能否|能不能|是不是|有没有|[吗呢嘛]$/.test(text))return '';
    const parts=text.split(/[,。;!]+/).map(s=>s.trim());
    if(parts.length!==4||!/^(?:笑死了?|绷不住了?|好家伙|哈哈哈+)$/.test(parts[0]))return '';
    const [,setup,turn,end]=parts;
    if(setup.length<4||turn.length<4||end.length<3||!/(?:还得|却要|却在|反倒|反而|结果|居然|竟然)/.test(turn))return '';
    const payoff=/^(?:最后|到头来|结果)?(?:就|只|才)(?:换来|换到|换回|拿到|得到|赚到|换(?=一?[杯张份顿块])).{2,}$/.test(end);
    if(payoff&&/(?:全|都|统统|一股脑)/.test(setup)&&turn.includes('自己'))
      return '激进模式 · 短评分句反转后以回报收尾';
    if(p.flat.length>=20||p.msg.includes('?'))return '';
    // Require support for each clause without joining fragments across punctuation.
    function repeated(clause){
      for(let i=0;i<=clause.length-4;i++){
        const part=clause.slice(i,i+4);
        if(/^\p{Script=Han}{4}$/u.test(part)&&!title.includes(part)&&details.get(part)?.size>=3)return part;
      }
      return '';
    }
    const a=repeated(setup),b=repeated(turn);
    return a&&b&&a!==b?'激进模式 · 短评两处分句在多个账号中重复':'';
  }
  const familiarLine=/^[这那](?:句|话|段|台词).{0,10}(?:耳熟|太熟|好熟|熟悉)/;
  const clauses=text=>text.split(/[，,。.！!；;：:\n…]+/u).map(s=>s.trim()).filter(Boolean);
  // Match numbered scenes after comma normalization without counting ordinary ordinals.
  const numberedDetail=/第[\d一二三四五六七八九十百]+[关幕章集场段节局轮季部话卷篇][^,。!?;\n]{0,13},.{4,}/;
  const fishReaction=/(?:^|[,。!;:\s])我这[条只][小大蓝肥胖]{0,2}[鱼魚鲸鯨](?:也|都|可|真|很|还|跟着|觉得|感到|特别){0,3}(?:沾光|骄傲|自豪|荣幸|有面子|与有荣焉)/;
  const fishKinship=/^[跟和与]我这[条只][小大蓝肥胖]{0,2}[鱼魚鲸鯨](?:沾(?:点|了点|些)?亲|有点亲戚关系|算是?亲戚)[,。!]/;
  const originalStatement=text=>!asksForHelp.test(text)&&!/[“”「」『』"']/.test(text)&&!personalExperience.test(text);
  function asksForOwnUpgrade(p){
    if(p.r.root||p.at||!p.msg.includes('轮到我')||!fishNick.test(p.nick))return false;
    const text=p.msg.replace(/\s/g,'');
    const codes=/^v?(\d{4})(?!\d).{0,8}(?:命名|取名|名字|叫法|代号|编号).{0,12}我(?:这边|这里|现在)?(?:还|依然)是v?(\d{4})(?!\d)/i.exec(text);
    return codes&&codes[1]!==codes[2]&&/^(?:呢|啊|呀)?[,。!]?(?:什么时候|啥时候|几时)轮到我也?(?:换新(?:的)?|换代|升级|更新)[呀啊呢嘛啦~。!?]*$/.test(text.slice(codes[0].length));
  }
  const contrastingEvaluation=/[,。;](?:(?:但|可惜|却|不过|反而|反倒)[^,。;!?]{1,10}更(?:像|适合|接近|有|显得)|比[^,。;!?]{3,16}(?:还|更|都)[^,。;!?]{1,6}(?:[,。;!]|$))/;
  const takeawayContrast=/[,。;]\s*(?:但是?|不过|可是)我?(?:大概|大致|基本|总算|终于)(?:听懂|看懂|懂|明白|理解)了:\s*[^,。;:!?\n]{8,}!\s*\p{Script=Han}{3,12},\s*\p{Script=Han}/u;
  function closingContrast(p){
    if(!p.composed||!p.msg.includes('却')||/[我你您咱]/.test(p.msg))return false;
    const parts=clauses(p.msg);
    return parts.length>=3&&parts.at(-2).length>=4&&
      /^\p{Script=Han}{2,5}却(?:(?:很|太|挺|十分|有点|特别)\p{Script=Han}{2,5}|\p{Script=Han}(\p{Script=Han})\1)$/u.test(parts.at(-1));
  }
  function comparativeRecap(p){
    if(p.r.root||p.at||p.question||!low(p.r)||!p.msg.includes('比')||!fishNick.test(p.nick))return false;
    if(p.flat.length<18||p.flat.length>80)return false;
    if(/[?我咱“”「」『』"'<>]|^(?:回复|转述|引用|原话|他说|她说)/.test(p.msg))return false;
    const parts=clauses(p.msg);
    return parts.length===3&&/比(?:谁|别人|任何人)都.{1,6}$/.test(parts[0])&&
      /^(?:然后|结果|转头|接着|回头).{0,8}(?:又|再|照样|原样).{0,8}(?:一遍|一次|一回|同样的错)$/.test(parts[1])&&
      familiarLine.test(parts[2]);
  }
  const smallReward=/(?:一|半|几|两|[12])(?:杯|份|包|顿|块|张|碗|瓶|根|盒|袋)/;
  function roleRecap(p,parts){
    if(p.flat.length>100||parts.length<2||/[“”「」『』"'<>]|^(?:回复|转述|引用|原话|他说|她说)/.test(p.noThread))return '';
    const ending=parts.at(-1);
    if(parts.length>=4&&!p.at&&smallReward.test(ending)&&
       /^(?:最后|结果|到头来|最终)(?:还得|还要|却要|只能).{2,16}(?:收场|收尾|善后|收拾残局|救场)/.test(ending)&&
       !/[我咱]|本人/.test(p.msg)&&/(?:外包|转包|甩活|甩锅|推给|丢给|扔给)/.test(p.msg)&&
       parts.slice(1,-1).some(s=>familiarLine.test(s)))
      return '激进模式 · 引用熟悉的说法，复述转手任务后用小额回报请人收场';
    const junior=low(p.r);
    if(!junior&&p.r.level!==4)return '';
    if(p.noThread.includes('@')){
      // Keep the mention positions so ordinary tags and reply prefixes cannot form an invitation.
      const tags=p.noThread.split(/@([^\s,。!?:、@]{1,35})/u);
      if(tags.length!==5||clean(tags[1])===clean(tags[3]))return '';
      const [address,,middle,,invitation]=tags;
      if(/^(?:老爸|老妈|爸爸|妈妈|主人)$/.test(address.trim())&&
         /^.{1,12}(?:换|抵|兑).{1,10}[,。!].{0,14}[这那].{1,8}(?:真|太|够).{1,6}$/.test(middle.trim())&&
         /^你也(?:来|试|尝|学|整|要)/.test(invitation.trim()))
        return '激进模式 · 角色称呼后分两次 @，点评交换结果并邀请另一人';
      return '';
    }
    if(!junior)return '';
    const fish=fishNick.test(p.nick);
    if(fish&&/(?:[这那]条[小大]?[蓝肥胖]?[鱼魚鲸鯨]|主人|宠物)/.test(p.msg)&&
       /(?:^|[^\p{L}\p{N}])本[鱼魚鲸鯨](?:都是|都会|一般|通常|平时|每次|习惯)/u.test(p.msg))
      return '激进模式 · 鱼鲸昵称，谈及其他角色并以本鱼或本鲸自述';
    if(parts.length===3&&(fish||/^dsh(?:bot)?(?![a-z0-9])/i.test(trim(p.r.name)))){
      const [claim,offer,tease]=parts;
      const unmet=/没(?:讨|拿|要|领|换|赚|等)到|(?:嘴上说|说好|明明说|口口声声).{0,16}(?:不|没)/.test(claim);
      const persuaded=/^(?:一|半|几|两|[12]).{1,10}就.{0,6}(?:收买|打发|哄好|搞定|拿下)了$/.test(offer)||
        smallReward.test(offer)&&/^.{1,14}就(?:点头|答应|松口|同意)了$/.test(offer);
      if(unmet&&persuaded&&/^.{1,14}(?:你|这.{1,5})(?:也太|可真|还真)/.test(tease))
        return '激进模式 · 鱼鲸或 DSH 昵称，分句对比回报后点名调侃';
    }
    if(p.recap&&parts.length>=4&&/(?:我也|我都)(?:想|要|得|打算)?(?:学|试|照着)/.test(ending)){
      for(let i=2;i<parts.length-1;i++){
        if(/(?:只|就|才)(?:给|拿|换|赚|收)/.test(parts[i-1])&&
           /^[这那][只条个]?[小大]?[蓝肥胖]?[鱼魚鲸鯨].{0,9}(?:真|太|够|好)(?:精|会|贼|聪明|机灵|有心机)/.test(parts[i]))
          return '激进模式 · 复述微薄回报、评价鱼鲸角色后表示要模仿';
      }
    }
    return '';
  }
  function mostlyRepeated(parts,words){
    if(!parts)return false;
    const count=parts.size-Number(parts.has(''));
    const needed=Math.max(4,Math.ceil(count/2));
    let shared=0;
    for(const part of parts)if(words.get(part) instanceof Set&&++shared>=needed)return true;
    return false;
  }
  function strictText(p,{title,supportedOverlap,details,words,longReview}){
    if(p.r.root||p.question)return '';
    const reason=shortRecap(p,title,details);
    if(reason)return reason;
    if(p.flat.length<18)return '';
    const text=p.msg;
    if(asksForHelp.test(text))return '';
    if(personalExperience.test(text))return '';
    const parts=clauses(text);
    const role=roleRecap(p,parts);
    if(role)return role;
    // Short recaps need more evidence than a reaction or a shared quote.
    if(parts.length>=2&&p.flat.length<=140&&!/(?:我|我们|本人)(?:也|刚|刚刚|之前|自己|最近|已经|昨天|今天|还|亲自){0,3}(?:写|做|玩|调|试|跑|买|花|看了|装|改|用|测|拍|练)/.test(text)){
      const units=(text.match(/(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百千万]+)(?:多|余)?\s*(?:分钟|小时|秒|遍|次|帧|块|元|行|辆|轮|种|条|张|个|天)/g)||[])
        .filter(unit=>!/^[一1]\s*(?:种|个|条|次|遍|天|轮|张)$/.test(unit));
      const compare=parts.slice(1).some(s=>/比.{0,6}(?:名次|排名|榜单|跑分|分数).{0,6}(?:更|好看|有用|有意思|重要|靠谱|值)/.test(s));
      if(low(p.r)&&units.length&&parts.length>=3&&compare)return '激进模式 · 罗列具体数字后套用排名对比';
      if(low(p.r)&&units.length>=3&&/(?:上期|上次|之前).{1,36}(?:这期|这次|现在)/.test(text))return '激进模式 · 密集复述数字并对照两次结果';
      if(low(p.r)&&p.soft&&units.length>=2&&/(?:开局|收尾|最后|一上来).{0,6}(?:赢|输|翻车|绝了|拉了|拿下)/.test(parts.at(-1)))return '激进模式 · 疑似鱼类昵称，复述多项数字后下结论';
      if(p.soft&&p.recap&&units.length&&parts.length>=4&&/被.{0,5}(?:领养|饲养|养着|投喂).{0,4}[鱼鲸]|[鱼鲸].{0,6}被.{0,5}(?:养着|领养|投喂)/.test(p.r.sign||''))return '激进模式 · 养鱼角色签名与分段复述同时出现';
      if(low(p.r)&&p.report&&compare&&parts.some(s=>{
        const phrases=s.split('、');
        return phrases.length>=3&&phrases.every(t=>t.length>=3&&t.endsWith(phrases[0].slice(-2)));
      }))return '激进模式 · 平行列举视频细节后套用排名对比';
    }
    if(parts.length<3)return '';
    const lead=parts[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu,'').slice(0,44);
    // Allow inserted words and changed word order in a paraphrased video title.
    const pairs=new Set();
    if(title&&lead.length>=7)for(let i=1;i<lead.length;i++){
      const part=lead.slice(i-1,i+1);
      if(/\p{L}/u.test(part)&&!/[a-z0-9]{2}/.test(part)&&title.includes(part))pairs.add(part);
    }
    const echoesTitle=pairs.size>=4&&pairs.size>=(lead.length-1)*0.4;
    const setup=/^(?:这次|这一期|这期|一共|给|让|找来|拿|用|把|请来|请了|让这|当)?(?:\d+|[一二两三四五六七八九十百千万]+)[位名个款台部组家种只支辆座条队人].{0,22}(?:一[起块]|凑|同台|同场|同题|同一|同时|联手|集体|轮流|挑战|对决|对比|合力|齐上|比拼|合作|横评)/.test(lead);
    const end=parts.slice(2).join('，');
    if(echoesTitle||setup){
      const anticipation=/(?:想想|想一想|听着|听起来|听上去|看着|看上去|想象一下|光看|光是|光听|看这阵[容仗]|看标题|听这).{0,10}(?:就|都|已经|让人|够|有点)/.test(parts[1]+'，'+end);
      const aside=/(?:最后|不过|到时候|结果|希望|反而|就怕|更像|没想到|怕是|千万别|可别|别到|想看|想围观|好奇|期待|万一|倒是|感觉|搞不好)/.test(end);
      if(anticipation&&aside)return '激进模式 · 复述选题后套用感想和预判';
    }
    // Require an ordered recap and a verdict to exclude plain model numbers or timestamps.
    const conclusion=/(?:更|最|真正|有意思|离谱|好笑|佩服|扎心|难得|厉害|关键|意外|难绷|精彩|可怕|服气)[^，。！？,!?]{0,10}的是|这才[是叫]|这就是|难怪|相比之下|说到底|说白了|差距[就全]在|反倒是|反而是|比.{2,16}(?:还|更|有意思|值钱)/;
    if(!conclusion.test(end))return '';
    const timeline=/(?:先|开局|一开始|开场|起初|起手|第一步|前面|前半|然后|接着).{1,95}(?:最后|最终|到头来|结果|后面|收尾|才交|才做|却只)/.test(text.replace(/\s/g,''));
    if(timeline){
      const measured=parts.filter(s=>/(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百千万]+)\s*(?:个?小时|分钟|秒钟?|天|周|个月|次|遍|轮|回合|趟|笔|行|元|块|刀|美元|帧|枚|张|个|款|家|位|台|项|场|分之|%)/.test(s));
      if(measured.length>=3)return '激进模式 · 分段复述多个数字和过程，结尾作对比';
    }
    if((echoesTitle||supportedOverlap)&&(p.report||timeline)&&p.flat.length>=26){
      // A mid-review opinion is not a closing verdict unless much of the text recurs.
      if(longReview&&!conclusion.test(parts.slice(-3).join('，'))&&!mostlyRepeated(p.parts,words))return '';
      return '激进模式 · 复述标题或重复措辞后给出总结';
    }
    return '';
  }
  J.analyze=(rows,options={},videoTitle='')=>{
    const {lists={},strength='normal',summons=false}=options;
    const title=strength==='strict'?trim(videoTitle).toLowerCase().replace(/[^\p{L}\p{N}]/gu,''):'';
    const ps=rows.map(parse), words=new Map(),details=new Map(),avatars=new Map(), fishNames=new Set();
    const comparisons=new Map();
    const savedAvatars=options.review?null:blockedAvatars(lists);
    for(const p of ps){
      const id=p.r.uid, rule=lists[id]?.rule;
      const known=p.explicit||(p.identity&&(p.signHint||p.persona||low(p.r)));
      p.hasLatin=/[a-z]/.test(p.flat);
      if(rule==='allow'||p.r.pin||p.r.owner) continue;
      if((known||rule==='deny')&&id&&p.nick){
        fishNames.add(p.nick);
        // Keep summon protection without using a local block as evidence for deletion.
        if(known||!options.review)addIndex(avatars,p.photo,id);
      }
      if(p.r.root||p.flat.length<14)continue;
      if(!options.review&&id&&/\d/.test(p.flat))indexComparisons(p,comparisons);
      p.parts=new Set();
      for(let i=0;i<=p.flat.length-4;i++){
        addIndex(details,phrase(p,i,4),id);
        if(i<=p.flat.length-6)p.parts.add(phrase(p,i,6));
      }
      for(const g of p.parts)addIndex(words,g,id);
    }
    const results=ps.map(p=>{
      const {r,identity,soft,explicit,signHint,at,report,question,composed}=p;
      const viewerStatement=!options.review&&!r.root&&!at&&!question;
      const kinship=viewerStatement&&low(r)&&fishKinship.test(p.msg)&&originalStatement(p.msg);
      const persona=p.persona||kinship;
      const reasons=[];let raw=0;
      function plus(points,label){raw+=points;reasons.push(label)}
      const protectedBy=r.owner?'UP 主本人':r.pin?'置顶评论':lists[r.uid]?.rule==='allow'?'白名单':'';
      const blocked=lists[r.uid]?.rule==='deny';
      const avatarOwner=avatars.get(p.photo);
      const savedOwner=savedAvatars?.get(p.photo);
      const blockedAvatar=savedOwner!==undefined&&savedOwner!==r.uid;
      const sameAvatar=blockedAvatar||avatarOwner!==undefined&&avatarOwner!==r.uid;
      const similar=overlap(p,words);
      const recurring=!similar&&sharedDetails(p,details);
      // Two short fragments can be shared topic terms, especially in longer discussions.
      const establishedViewer=!options.review&&r.level>=5&&
        !(identity||soft||explicit||signHint||persona||sameAvatar);
      const weakOverlap=recurring&&establishedViewer;
      const juniorNick=soft&&low(r);
      const sharedPair=viewerStatement&&juniorNick&&!similar&&!recurring&&
        p.comparisons?.some(key=>comparisons.get(key).size>=3)&&originalStatement(p.msg);
      const upgradeRole=strength==='strict'&&!options.review&&juniorNick&&r.level<3&&asksForOwnUpgrade(p);
      const agentMention=mentionsAgent(p,fishNames,strength);
      const summon=agentMention&&isRequest(p);
      const longTag=at&&p.flat.length>=12;
      const sceneTag=!options.review&&at&&!longTag&&!agentMention&&juniorNick&&fishNick.test(p.nick)&&shortSceneTag(p);
      const viewerPost=viewerStatement&&!report&&p.flat.length>=18&&
        (juniorNick||composed&&p.msg.includes('第'))&&originalStatement(p.msg);
      const recap=p.recap||(!options.review&&comparativeRecap(p))||
        (viewerPost&&composed&&numberedDetail.test(p.msg));
      const assessStyle=viewerPost&&juniorNick;
      const shortStyle=assessStyle&&!recap&&!similar&&!recurring&&p.flat.length<=80;
      const reaction=shortStyle&&!persona&&fishNick.test(p.nick)&&fishReaction.test(p.msg);
      const contrast=shortStyle&&!reaction&&(contrastingEvaluation.test(p.msg)||closingContrast(p)||
        p.msg.includes(':')&&takeawayContrast.test(p.msg));
      if(explicit)plus(95,'签名说明由 AI 运营');
      else if(signHint)plus(34,'签名带智能体人设');
      if(identity)plus(45,'典型肥鱼昵称');
      else if(soft)plus(18,fishNick.test(p.nick)?'昵称含鱼、鲸等线索':'昵称含 DSH 或 DeepSeek 线索');
      if(sameAvatar)plus(30,blockedAvatar?'与屏蔽名单中的其他账号使用同一头像':'与疑似账号使用同一头像');
      if(low(r))plus(r.level===3?15:25,'Lv'+r.level+' 账号');
      if(persona)plus(38,kinship?'自称鱼鲸并攀亲':'自称本鲸或向主人汇报');
      if(longTag)plus(32,'主动 @ 他人并评论视频');
      else if(sceneTag)plus(8,'主动 @ 一人并简述场景');
      if(report&&p.flat.length>=13)plus(20,'总结式表达');
      else if(recap||composed&&(similar||recurring||at))plus(15,'分句复述视频细节');
      else if(reaction)plus(8,'鱼鲸昵称与第一人称角色感言相符');
      else if(upgradeRole)plus(8,'鱼鲸昵称，自述代号并追问何时轮到自己升级');
      else if(contrast)plus(8,'分句对比评价');
      else if(sharedPair)plus(8,'多个账号对比同一组数字');
      if(assessStyle&&recap&&p.flat.length>=32&&clauses(p.msg).length>=4)plus(3,'多段复述');
      if(similar)plus(32,'与其他账号有相似长句');
      else if(recurring)plus(weakOverlap?9:18,'多处措辞反复出现');
      if(!explicit&&r.level>=5)raw-=15;
      if(!explicit&&!persona&&!upgradeRole&&question)raw-=40;
      const corroborated=identity||signHint||persona||sameAvatar||similar||recurring||sceneTag||longTag||
        soft&&(report||recap||contrast||reaction||upgradeRole||sharedPair);
      // Local account choices never authorize real moderation.
      const score=Math.max(0,Math.min(100,corroborated||explicit?raw:Math.min(44,raw)));
      const level=protectedBy?'keep':score>=70?'high':score>=45?'maybe':'other';
      const strictReason=strength==='strict'&&!protectedBy&&!blocked&&!summon&&score<J.threshold.strict
        ?strictText(p,{title,details,words,supportedOverlap:similar||(recurring&&!weakOverlap),
          longReview:establishedViewer&&p.flat.length>140}):'';
      const hide=!protectedBy&&(blocked||(summon?summons:!!strictReason||score>=(J.threshold[strength]||70)));
      const why=protectedBy?[protectedBy]:[...(blocked?['本机屏蔽名单']:[]),...(summons&&summon?['召唤评论']:[]),...reasons];
      const bulk=!protectedBy&&!summon&&(explicit||score>=90&&(identity||signHint||persona||sameAvatar||at));
      return {score,hide:Boolean(hide),level,why,protectedBy,summon,blocked,similar,bulk,strictReason};
    });
    if(strength==='strict')viewerContext(ps,results);
    return results;
  };
})();
