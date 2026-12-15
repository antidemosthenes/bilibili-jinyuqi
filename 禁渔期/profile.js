// The page can influence these hints. Only the local display filter may use them.
// No network, extension messaging or moderation actions in the page world.
(() => {
  'use strict';
  document.addEventListener('jy:profile', event => {
    const el = event.composedPath()[0];
    if (!['BILI-COMMENT-RENDERER', 'BILI-COMMENT-REPLY-RENDERER'].includes(el?.tagName)) return;
    const data = el.data;
    const member = data?.member;
    if (!member || !member.mid) return;
    el.dispatchEvent(new CustomEvent('jy:hint', {detail:JSON.stringify({
      uid:String(member.mid), rid:String(data.rpid_str || data.rpid || ''),
      sign:String(member.sign || '').slice(0,300),
      level:member.level_info?.current_level,
      text:String(data.content?.message || '').slice(0,4200),
      time:String(data.ctime || ''), owner:!!(data.reply_control?.is_up || data.is_up),
      avatar:String(member.avatar||'').slice(0,240)
    })}));
  },true);
})();
