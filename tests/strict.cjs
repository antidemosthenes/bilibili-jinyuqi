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
