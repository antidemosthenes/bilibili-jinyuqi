# 禁渔期 Aggro v1.3.0

**让「激进」档更激进。** Aggro 额外过滤模板化短评和角色口吻的复述。在「过滤强度」中选择「激进」即可启用，默认仍为「标准」。

这是 [antidemosthenes 独立维护的分支](https://github.com/antidemosthenes/bilibili-jinyuqi)的首个版本，基于 [ueboxai 的禁渔期 v1.2.1](https://github.com/ueboxai/bilibili-jinyuqi/tree/967ba1037b6cd49cfde3432e8b13e2b79fa8f880) 修改。感谢上游作者及贡献者。本分支独立发布和提供支持，沿用 Apache-2.0 许可证。

## 本版变化

- 激进档新增反转短评、角色口吻的复述和回复、分两次 @ 邀约等识别规则。若误伤普通玩笑，可在「查看明细」中恢复显示。
- 观众模式调整复述评分，降低 Lv5–6 账号仅因讨论相同话题而被误判的风险。UP 主审核不采用这些新增评分规则。
- 修复评论内容、等级图标和楼中楼延迟加载时漏判，以及部分评论已计数却仍然可见的问题。支持英文和简体中文路径的视频页。
- 在「过滤明细」中一键屏蔽，先排除召唤评论，再按 UID 去重。刷新或切换视频前可撤销上次批量屏蔽。自动隐藏不会修改名单。
- 在「屏蔽与白名单」中导出或导入 JSON 备份，跨浏览器迁移时保留目标浏览器已有的规则。名单每页显示 50 个账号。
- 减少滚动时的重复评分和文本比对占用的内存。
- 本机屏蔽账号不会因为共用头像而提高其他作者的审核分数。提交删除前再次检查白名单。删除需逐批授权，插件无法撤销。

## 安装

1. 下载下方的 **jinyuqi-aggro.zip**。可用同页的 `jinyuqi-aggro.zip.sha256` 核对文件。
2. 将 ZIP 解压到独立目录。若已安装上游版，建议先停用，避免两个扩展同时处理评论。保留上游安装目录，独立安装不会自动迁移旧名单。
3. 在桌面版 Chrome 打开 `chrome://extensions/`，或在 Edge 打开 `edge://extensions/`。开启开发者模式，加载解压后的 **禁渔期** 文件夹。
4. 刷新视频页。需要增强短评过滤时，打开「禁渔期 Aggro」并选择「激进」。

[本版使用说明](https://github.com/antidemosthenes/bilibili-jinyuqi/blob/aggro-v1.3.0/禁渔期/使用说明.md) · [来源与修改说明](https://github.com/antidemosthenes/bilibili-jinyuqi/blob/aggro-v1.3.0/NOTICE)
