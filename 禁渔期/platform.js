// Modified by antidemosthenes to preserve review protections during rescans and submission.
(() => {
  'use strict';
  const J=globalThis.JY, api='https://api.bilibili.com';
  const check=x=>{if(!x)throw new Error('B 站返回的数据不完整，请刷新视频后再试。')};
  const id=J.numberId;
  const valid=x=>{const v=id(x);check(v);return v};
  const fmt=x=>String(x??'').trim();
  const childId=v=>v===0||v==='0'?'':valid(v);
  const path={
    me:'/x/web-interface/nav',view:'/x/web-interface/view',
    list:'/x/v2/reply/wbi/main',thread:'/x/v2/reply/reply',del:'/x/v2/reply/del'
  };
  const msg=new Map([[-101,'请先在原视频页登录 B 站。'],[-111,'授权状态已变化，需刷新视频重新登录。'],
    [-403,'B 站拒绝访问，请核对登录状态与稿件权限。'],[-412,'B 站限制了本次访问，已停止。请稍后重试。'],
    [-352,'B 站需要验证，请先回到视频页完成验证。'],[12002,'此稿件已关闭评论。'],
    [12006,'该评论已不存在。'],[12007,'没有操作该评论的权限。']]);
  // MD5 over UTF-8 for the platform's WBI query checksum. No account secret is used here.
  function md5(text){
    const src=new TextEncoder().encode(text), buf=new Uint8Array(Math.ceil((src.length+9)/64)*64);
    buf.set(src);buf[src.length]=128;
    const v=new DataView(buf.buffer);
    v.setUint32(buf.length-8,src.length*8,true);
    const h=new Int32Array([0x67452301,0xefcdab89,0x98badcfe,0x10325476]);
    const shifts=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
    for(let off=0;off<buf.length;off+=64){
      let [a,b,c,d]=h;
      for(let i=0;i<64;i++){
        const round=i>>4;
        const f=[(b&c)|(~b&d),(d&b)|(~d&c),b^c^d,c^(b|~d)][round];
        const k=[i,5*i+1,3*i+5,7*i][round]&15, s=shifts[round*4+(i&3)];
        const x=(a+f+(Math.floor(Math.abs(Math.sin(i+1))*4294967296)|0)+v.getInt32(off+4*k,true))|0;
        [a,b,c,d]=[d,(b+((x<<s)|(x>>>(32-s))))|0,b,c];
      }
      h[0]+=a;h[1]+=b;h[2]+=c;h[3]+=d;
    }
    return Array.from(h,n=>[0,8,16,24].map(b=>((n>>>b)&255).toString(16).padStart(2,'0')).join('')).join('');
  }
  function signed(args,images,time=Math.floor(Date.now()/1000)){
    const parts=[images?.img_url,images?.sub_url].map(x=>String(x).match(/\/([0-9a-f]{32})\./i)?.[1]||'').join('');
    check(parts.length===64);
    const key=[46,47,18,2,53,8,23,32,15,50,10,31,58,3,45,35,27,43,5,49,33,9,42,19,29,28,14,39,12,38,41,13].map(n=>parts[n]).join('');
    const obj={...args,wts:time};
    const q=Object.keys(obj).sort().map(k=>encodeURIComponent(k)+'='+encodeURIComponent(String(obj[k]).replace(/[!'()*]/g,''))).join('&');
    return q+'&w_rid='+md5(q+key);
  }
  class WebError extends Error {constructor(message,code){super(message);this.code=code}}
  async function request(route,params,signal,body){
    signal?.throwIfAborted();
    const query=typeof params==='string'?params:new URLSearchParams(params).toString();
    const url=api+path[route]+(query?'?'+query:'');
    let reply;
    try{
      const timeout=AbortSignal.timeout(16000);
      const res=await fetch(url,{method:body?'POST':'GET',body,credentials:'include',cache:'no-store',
        redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout});
      if(!res.ok)throw new WebError('B 站请求失败（HTTP '+res.status+'），已停止。',res.status);
      reply=await res.json();
    }catch(e){
      if(e instanceof WebError||signal?.aborted)throw e;
      throw new WebError('网络中断或 B 站没有返回可识别的结果，请检查原视频页。',0);
    }
    if(reply?.code!==0)throw new WebError(msg.get(reply?.code)||'B 站未接受请求（'+String(Number(reply?.code))+'）。',reply?.code);
    if(!body)check(reply.data&&typeof reply.data==='object');
    return reply.data;
  }
  const pause=(ms,signal)=>new Promise((resolve,reject)=>{
    signal?.throwIfAborted();
    const t=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve()},ms);
    function stop(){clearTimeout(t);reject(signal.reason)}
    signal?.addEventListener('abort',stop,{once:true});
  });
  function assertPage(session){
    if(!session.video||J.video()!==session.video)throw new Error('原标签页已切换稿件，请从当前视频重新进入。');
  }
  async function session(video,signal){
    assertPage({video});
    const me=await request('me',{},signal);
    if(me.isLogin!==true||!id(me.mid))throw new Error('请先在视频页登录 B 站。');
    const v=await request('view',video.startsWith('av')?{aid:video.slice(2)}:{bvid:video},signal);
    if(String(me.mid)!==String(v.owner?.mid))throw new Error('当前账号不是这条视频的投稿人。可使用本地过滤，不能执行删评。');
    check(v.bvid===video||'av'+v.aid===video);
    check(/^BV[a-zA-Z0-9]{10}$/.test(v.bvid));
    assertPage({video});
    return {video,uid:valid(me.mid),name:fmt(me.uname),oid:valid(v.aid),bvid:v.bvid,title:fmt(v.title),images:me.wbi_img};
  }
  async function recheck(s,signal){
    const fresh=await session(s.video,signal);
    if(fresh.uid!==s.uid||fresh.oid!==s.oid||fresh.bvid!==s.bvid)throw new Error('登录账号或稿件已变化，请重新扫描。');
    return fresh;
  }
  function onVideo(data,s){
    check(String(data?.upper?.mid)===s.uid);
    if(data.config?.read_only===true)throw new Error('当前评论区处于只读状态。');
  }
  function pinSet(data){
    const list=[data.top?.upper,data.top?.admin,data.top?.vote,data.upper?.top,
      ...(data.top_replies||[])].filter(v=>v&&typeof v==='object'&&!Array.isArray(v));
    return new Set(list.map(r=>id(r.rpid_str||r.rpid)).filter(Boolean));
  }
  function normalized(r,s,root='',pins=new Set()){
    check(r&&Number(r.type)===1&&String(r.oid_str||r.oid)===s.oid);
    const rid=valid(r.rpid_str||r.rpid),uid=valid(r.mid_str||r.mid);
    const actualRoot=childId(r.root_str??r.root);
    check(root===actualRoot&&(!r.member?.mid||String(r.member.mid)===uid));
    const level=r.member?.level_info?.current_level;
    const hasCount=Number.isSafeInteger(r.rcount)&&r.rcount>=0;
    const count=hasCount?Math.max(r.rcount,Array.isArray(r.replies)?r.replies.length:0):null;
    const text=String(r.content?.message??'');
    const pin=pins.has(rid)||!!(r.is_top||r.reply_control?.is_top||r.reply_control?.is_top_upper||r.reply_control?.is_top_admin);
    return {rid,root,uid,name:fmt(r.member?.uname)||'UID '+uid,owner:uid===s.uid,pin,
      sign:fmt(r.member?.sign).slice(0,300),avatar:fmt(r.member?.avatar),level:Number.isInteger(level)?level:null,
      text,ctime:r.ctime,parent:String(r.parent_str??r.parent??'0'),count,
      media:Boolean(r.content?.pictures?.length||r.content?.audio||r.content?.rich_text?.note),
      invalid:!r.member?.uname||!text.trim()||!Number.isSafeInteger(r.ctime)||r.ctime<=0||!!r.invisible||!!r.is_deleted};
  }
  async function main(s,offset,signal){
    assertPage(s);
    const query=signed({type:1,oid:s.oid,mode:2,plat:1,web_location:1315875,
      pagination_str:JSON.stringify({offset})},s.images);
    const data=await request('list',query,signal);
    onVideo(data,s);check(data.cursor&&typeof data.cursor.is_end==='boolean');
    return data;
  }
  async function thread(s,rid,pn,signal){
    assertPage(s);
    const data=await request('thread',{type:1,oid:s.oid,root:valid(rid),ps:20,pn},signal);
    onVideo(data,s);
    check(String(data.root?.rpid_str||data.root?.rpid)===rid&&Number.isInteger(data.page?.count)&&data.page.count>=0);
    return data;
  }
  async function scan(s,signal,progress){
    const seen=new Map(),pins=new Set(),cursors=new Set(),gaps=new Set();
    let offset='',page=0,subPages=0,reported=0,empty=0;
    const put=row=>{
      const known=seen.get(row.rid);
      if(known){
        check(known.uid===row.uid&&row.root===known.root&&row.text===known.text);
        row.pin ||= known.pin;
        row.media ||= known.media;
        row.invalid ||= known.invalid;
        if(known.count!==null&&row.count!==null)row.count=Math.max(known.count,row.count);
      }
      seen.set(row.rid,row);
    };
    do {
      if(cursors.has(offset))throw new Error('B 站重复返回同一页，扫描已停止。');
      cursors.add(offset);
      if(page)await pause(550,signal);
      const data=await main(s,offset,signal);page++;
      for(const v of pinSet(data))pins.add(v);
      if(data.cursor.all_count>0)reported=Number(data.cursor.all_count);
      const entries=[...(data.replies||[]),...(data.top_replies||[])];
      for(const extra of [data.top?.upper,data.top?.admin,data.top?.vote,data.upper?.top]){
        if(extra?.rpid&&extra.member&&Number(extra.type)===1)entries.push(extra);
      }
      let added=0;
      for(const r of entries){
        const row=normalized(r,s,'',pins);
        if(!seen.has(row.rid))added++;
        put(row);
        for(const x of r.replies||[])put(normalized(x,s,row.rid,pins));
      }
      progress({count:seen.size,page,reported,subPages});
      if(data.cursor.is_end)break;
      const next=data.cursor.pagination_reply?.next_offset;
      empty=added?0:empty+1;
      if(empty>10||!next||typeof next!=='string'||next.length>8192)throw new Error('未收到连续的评论分页，扫描未完成。请稍后重新扫描。');
      offset=next;
    }while(true);
    const have=new Map();
    for(const r of seen.values())if(r.root)have.set(r.root,(have.get(r.root)||0)+1);
    for(const r of seen.values()){
      if(r.root)continue;
      if(pins.has(r.rid))r.pin=true;
      if(r.count!==null&&r.count<=(have.get(r.rid)||0))continue;
      let pn=1,read=0;
      do{
        await pause(550,signal);
        const d=await thread(s,r.rid,pn++,signal);subPages++;
        const items=d.replies||[];
        const expected=d.page.count;
        for(const child of items)put(normalized(child,s,r.rid,pins));
        r.count=Math.max(r.count||0,expected,items.length);
        progress({count:seen.size,page,reported,subPages});
        read+=items.length;
        if(read>=expected)break;
        if(!items.length||pn>Math.ceil(expected/Math.max(d.page.size||20,1))+1){gaps.add(r.rid);break}
      }while(true);
    }
    const replies=new Map();
    for(const r of seen.values())if(r.root)replies.set(r.root,(replies.get(r.root)||0)+1);
    for(const r of seen.values())if(!r.root){
      const n=replies.get(r.rid)||0;
      if(r.count>n)gaps.add(r.rid);
      if(n>0)r.count=Math.max(r.count||0,n);
    }
    await recheck(s,signal);
    return {rows:[...seen.values()],gaps:gaps.size,reported};
  }
  // No POST on missing/changed data. Full UI review is an independent requirement.
  function protect(row,lists){
    if(row.owner)return 'UP 主本人';
    if(row.pin)return '置顶评论';
    if(lists[row.uid]?.rule==='allow')return '白名单';
    if(row.invalid||row.media)return '内容需在原站核对';
    if(row.count===null)return '回复数未知';
    if(row.count>0)return '含 '+row.count+' 条回复';
    return '';
  }
  async function inspect(s,r,signal){
    const fresh=await recheck(s,signal);
    const first=await main(fresh,'',signal),pins=pinSet(first);
    if(pins.has(r.rid))return '已置顶';
    const root=r.root||r.rid;
    let target=null;
    for(let pn=1;!target;pn++){
      const page=await thread(s,root,pn,signal);
      if(!r.root){
        if(page.page.count>0)return '出现新回复';
        target=page.root;
      } else {
        const items=page.replies||[];
        target=items.find(x=>String(x.rpid_str||x.rpid)===r.rid);
        if(!target){
          if(!items.length||pn*Math.max(1,page.page.size||20)>=page.page.count)return '回复已变化';
          await pause(550,signal);
        }
      }
    }
    const live=normalized(target,s,r.root,pins);
    if(['rid','uid','root','parent','text','ctime','name','sign','level','avatar'].some(k=>r[k]!==live[k]))return '内容或账号已变化';
    return protect(live,{});
  }
  async function remove(s,r,signal){
    // Only read the named anti-CSRF value in the video tab. No cookie export or logging.
    if(!globalThis.cookieStore)throw new Error('请更新浏览器后再试，当前版本无法读取站点校验值。');
    const csrf=(await cookieStore.get('bili_jct'))?.value;
    if(!csrf||!/^[a-z0-9]{32}$/i.test(csrf))throw new Error('缺少站点校验值，请重新登录后再试。');
    const {lists}=await J.settings();
    assertPage(s);signal.throwIfAborted();
    if(lists[r.uid]?.rule==='allow')return '白名单';
    const body=new URLSearchParams({type:'1',oid:valid(s.oid),rpid:valid(r.rid),csrf});
    // Once dispatched, observe this request to completion even when the batch stops.
    try{await request('del',null,null,body)}
    catch(e){e.submitted=true;throw e}
  }
  J.platform={session,scan,inspect,protect,remove,recheck,assertPage,pause};
})();
