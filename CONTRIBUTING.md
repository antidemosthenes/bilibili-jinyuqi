# 参与开发

## 反馈误判或漏判

请在 [Issues](https://github.com/ueboxai/bilibili-jinyuqi/issues) 说明插件版本、Chrome 版本、过滤档位、是否开启「隐藏召唤评论」、预期行为与实际结果。可以用改写的句子复现，保留关键标点和前后文即可。

请勿粘贴原始评论列表、真实账号、私信、Cookie、浏览器网络导出文件或带登录信息的截图。安全问题请走[私密反馈](SECURITY.md)。

## 修改和验证

1. 加载仓库下的 `禁渔期` 文件夹。改动后在 `chrome://extensions/` 点重新加载，并刷新视频页。
2. 本地过滤规则在 `engine.js`，页面显示逻辑在 `viewer.js`。审核流程由 `review.js`、`moderator.js` 和 `platform.js` 配合完成。页面传来的资料只可用作显示过滤的参考。
3. 在 `tests/` 添加虚构用例，尽量同时验证应该保留的相似说法。运行 `npm test` 和 `python scripts/package.py`。无需安装 npm 包。
4. 在拉取请求里说明用户能观察到的变化和验证结果。涉及 UP 主模式时，使用模拟数据和接口验证身份变化、取消、过期与重复提交。不要对真实评论做删除测试。

## 维护者发布

同步更新扩展清单、使用说明、离线安装指南和 `package.json` 里的版本号，并新建对应的 `releases/vX.Y.Z.md`。合并后从测试通过的提交推送对应的 `vX.Y.Z` 标签。GitHub Actions 会检查版本、运行测试、打包，并把 ZIP 放到对应的 GitHub Release。
