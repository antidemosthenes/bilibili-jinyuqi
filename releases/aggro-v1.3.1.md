# 禁渔期 Aggro v1.3.1

本版改进短评识别，减少激进档误隐藏长评的情况。各档过滤分数线和 UP 主审核规则保持不变。

## 本版变化

- 结合账号等级和昵称，为分句对比、多段复述和单次 @ 后的场景短评调整评分。普通邀约、常见提问和召唤不加场景短评分。
- 修复「第七关」「第三幕」等序号后使用逗号时的复述漏判，兼容中英文逗号。
- 对缺少其他可疑线索的 Lv5–6 长评，激进档会区分中途表达的偏好和结尾总结。大段重复的评论仍可被隐藏。
- 减少相似措辞比对和总结识别时的重复计算。

## 安装与更新

1. 下载 **jinyuqi-aggro.zip** 并解压。可用同页的 `jinyuqi-aggro.zip.sha256` 核对文件。
2. 打开 `chrome://extensions/` 或 `edge://extensions/`。首次安装时，开启「开发者模式」，点「加载已解压的扩展程序」，选择解压后的「禁渔期」文件夹。
3. 已安装 Aggro 的用户可将新文件覆盖到原目录，再点「重新加载」。保留原路径，无需卸载。
4. 刷新 B 站视频页。若有误判，可在「查看明细」中恢复显示。

[本版使用说明](https://github.com/antidemosthenes/bilibili-jinyuqi/blob/aggro-v1.3.1/禁渔期/使用说明.md) · [来源与修改说明](https://github.com/antidemosthenes/bilibili-jinyuqi/blob/aggro-v1.3.1/NOTICE)
