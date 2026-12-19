'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = name => fs.readFileSync(__dirname+'/../禁渔期/'+name+'.js','utf8');
const video = 'BV1234567890';
const reviewURL = 'chrome-extension://test/review.html';

function fixture() {
  const messages=[], posts=[], lists={};
  const state={messages,posts,lists,now:1000};
  const chrome={
    runtime:{id:'test',getURL:()=>reviewURL,onConnect:{addListener(fn){state.connect=fn}}},
    storage:{local:{get:async()=>({lists}),set:async()=>{}}}
  };
  const context=vm.createContext({
    chrome,window:{top:null},crypto,AbortController,AbortSignal,URLSearchParams,TextEncoder,Date:{now:()=>state.now},
    setInterval:()=>1,clearInterval(){},location:new URL('https://www.bilibili.com/video/'+video+'/'),
    cookieStore:{get:async()=>({value:'x'.repeat(32)})},
    fetch:async(url,opts)=>{
      assert.equal(opts.method,'POST');
      posts.push(opts.body.get('rpid'));
      return {ok:true,json:async()=>({code:0})};
    }
  });
  context.window.top=context.window;
  for(const file of ['engine','platform','moderator'])vm.runInContext(source(file),context);
  const {platform}=context.JY;
  const avatar='/bfs/face/'+'a'.repeat(32)+'.jpg';
  const row={rid:'11',uid:'1',name:'测试',text:'普通留言',count:0,level:2,avatar};
  const rows=[
    row,
    {...row,rid:'12',uid:'2',name:'另一个观众'},
    {...row,rid:'13',uid:'3',avatar:'',sign:'本账号由AI托管'},
    {...row,rid:'14',uid:'4',sign:'本账号由AI托管',pin:true}
  ];
  const session={video,bvid:video,oid:'1'};
  Object.assign(platform,{
    session:async()=>session,recheck:async()=>session,scan:async()=>({rows}),
    inspect:async()=>'',pause:async()=>{}
  });
  state.platform=platform;
  state.connect({
    name:'jy-review',sender:{id:'test',url:reviewURL+'#1/'+video},
    postMessage:m=>messages.push(m),
    onMessage:{addListener(fn){state.receive=fn}},
    onDisconnect:{addListener(fn){state.disconnect=fn}}
  });
  state.send=async(kind,extra={})=>{
    state.receive({kind,...extra});
    await new Promise(resolve=>setImmediate(resolve));
    return messages.at(-1);
  };
  state.scan=async()=>{
    assert.equal((await state.send('open')).kind,'ready');
    assert.equal((await state.send('scan')).kind,'complete');
    return messages.find(m=>m.kind==='rows').items;
  };
  return state;
}

test('本机屏蔽不能通过同头像提升审核资格，受保护的评论不可提交', async()=>{
  const f=fixture();
  f.lists[1]={rule:'deny'};
  const rows=await f.scan();
  assert.equal(rows[1].group,'other');
  assert.equal(rows[3].guard,'置顶评论');
  for(const ids of [['12'],['14'],['13','13'],['13','404']]){
    assert.equal((await f.send('prepare',{ids})).kind,'invalid');
  }
  assert.deepEqual(f.posts,[]);
});

test('取消和过期授权均无效，确认码只能使用一次',async()=>{
  const f=fixture();
  await f.scan();
  const prepare=()=>f.send('prepare',{ids:['13']});
  const authorize=token=>f.send('authorize',{confirmed:true,token});
  const first=await prepare();
  await f.send('cancel');
  await authorize(first.token);
  const expired=await prepare();
  f.now=expired.until;
  assert.equal((await authorize(expired.token)).kind,'invalid');
  const next=await prepare();
  await authorize(first.token);
  await f.send('authorize',{token:next.token,confirmed:false});
  assert.deepEqual(f.posts,[]);
  assert.equal((await authorize(next.token)).summary.accepted,1);
  await authorize(next.token);
  assert.deepEqual(f.posts,['13']);
  assert.equal((await prepare()).kind,'invalid');
});

test('复核期间新增白名单、停止或断开连接都会阻止提交',async()=>{
  for(const action of ['allow','stop','disconnect']){
    const f=fixture();
    await f.scan();
    const {token}=await f.send('prepare',{ids:['13']});
    f.platform.inspect=async()=>{
      if(action==='allow')f.lists[3]={rule:'allow'};
      if(action==='stop')f.receive({kind:'stop'});
      if(action==='disconnect')f.disconnect();
      return '';
    };
    const result=await f.send('authorize',{token,confirmed:true});
    assert.deepEqual(f.posts,[],action);
    if(action==='allow')assert.equal(result.summary.skipped,1);
  }
});

test('扫描保留重复记录的保护标记，提交前重新核对头像、置顶和回复',async()=>{
  const owner={mid:99};
  const row={
    rpid:12,mid:2,oid:1,type:1,root:0,rcount:0,ctime:12345,
    member:{mid:2,uname:'测试',avatar:'original'},content:{message:'测试评论'}
  };
  const image='/'+'a'.repeat(32)+'.png';
  const me={...owner,isLogin:true,wbi_img:{img_url:image,sub_url:image}};
  const list={upper:owner,cursor:{is_end:true},replies:[{...row,is_top:true},row]};
  const thread={upper:owner,page:{count:0},root:row};
  const responses={
    '/x/web-interface/nav':me,
    '/x/web-interface/view':{owner,aid:1,bvid:video},
    '/x/v2/reply/wbi/main':list,
    '/x/v2/reply/reply':thread
  };
  const context=vm.createContext({
    location:new URL('https://www.bilibili.com/video/'+video+'/'),
    AbortSignal,URLSearchParams,TextEncoder,
    fetch:async(url,opts)=>{
      assert.equal(opts.method,'GET');
      const data=responses[new URL(url).pathname];
      assert.ok(data);
      return {ok:true,json:async()=>({code:0,data})};
    }
  });
  for(const file of ['engine','platform'])vm.runInContext(source(file),context);
  const p=context.JY.platform,signal=new AbortController().signal;
  const session=await p.session(video,signal);
  const scan=async()=> (await p.scan(session,signal,()=>{})).rows;
  const first=await scan();
  assert.equal(first.length,1);
  assert.equal(p.protect(first[0],{}),'置顶评论');
  list.replies=[row];
  const [candidate]=await scan();
  const inspect=()=>p.inspect(session,candidate,signal);
  assert.equal(await inspect(),'');
  thread.root={...row,member:{...row.member,avatar:'changed'}};
  assert.equal(await inspect(),'内容或账号已变化');
  thread.root=row;
  thread.page.count=1;
  assert.equal(await inspect(),'出现新回复');
  thread.page.count=0;
  list.top_replies=[row];
  assert.equal(await inspect(),'已置顶');
});
