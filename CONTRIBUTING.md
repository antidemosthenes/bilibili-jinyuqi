# 开发与发布禁渔期 Aggro

本文由 antidemosthenes 基于上游贡献指南修改。请将改动提交到 [本分支](https://github.com/antidemosthenes/bilibili-jinyuqi) 的 `main`。

## 反馈误判或漏判

如本分支已开放 Issues，请提供 Aggro 和浏览器版本、过滤档位、召唤评论设置、预期行为和实际结果。用虚构账号与改写后的短句复现，保留必要的标点和上下文。请勿上传原始评论、私信、凭据、网络日志或含个人信息的截图。安全问题请[私密反馈](SECURITY.md)。

## 本地验证

需要 Node.js 22+、uv 和 Python 3.10+，无需安装项目依赖。

1. 在 Chrome 或 Edge 加载 `禁渔期` 文件夹。修改后重新加载扩展，再刷新视频页。
2. 在 `engine.js` 修改过滤规则，在 `viewer.js` 处理页面交互，在 `worker.js` 写入名单。审核流程由 `review.js`、`moderator.js` 和 `platform.js` 共同处理。
3. 用虚构数据覆盖应隐藏和应保留的情况。审核测试只用模拟接口，禁止对真实评论做删除测试。
4. 运行 `npm test` 和 `npm run build`。用浏览器打开 `tests/viewer.html`，等全部检查完成。CI 会在 Chrome 中用解压后的扩展文件运行同一组检查。
5. 记录验证结果。保留版权和归属声明，在修改过的上游文件中注明改动，并同步更新 `NOTICE`。

## 发布到本分支

在[本分支 Actions](https://github.com/antidemosthenes/bilibili-jinyuqi/actions) 确认工作流已启用，发布任务可写入仓库内容。手动运行工作流只执行检查和打包。

同步 `禁渔期/manifest.json`、`package.json`、`禁渔期/使用说明.md` 和 `安装指南.html` 的版本号。创建 `releases/aggro-vX.Y.Z.md`，首行为 `# 禁渔期 Aggro vX.Y.Z`，正文写明 `jinyuqi-aggro.zip`。更新 README 中的发布说明链接。

在仓库根目录用 PowerShell 验证版本和安装包。

```powershell
$version = (Get-Content -Raw -Encoding UTF8 package.json | ConvertFrom-Json).version
$tag = "aggro-v$version"
npm.cmd test
npm.cmd run build -- --tag $tag
Get-FileHash dist/jinyuqi-aggro.zip -Algorithm SHA256
Get-Content dist/jinyuqi-aggro.zip.sha256
git remote get-url origin
git status --short
```

确认校验值一致、工作区干净、`origin` 指向 `antidemosthenes/bilibili-jinyuqi`，且当前提交已推送到 `main` 并通过检查。**推送以下标签会触发公开发布。**

```powershell
git tag -a $tag -m "禁渔期 Aggro v$version"
git push origin "refs/tags/$tag"
```

CI 验证标签、主分支历史和发布说明后，发布测试通过的 ZIP 及 SHA-256 文件。上游 `v*` 标签不会触发发布。从 [Releases](https://github.com/antidemosthenes/bilibili-jinyuqi/releases) 下载并复核。

后续修订请使用新版本号。仅 `aggro-v1.3.1` 支持在原发布页替换安装包、校验文件和说明。移动该标签前先备份旧文件，确认新提交已通过主分支检查。替换后提醒用户重新下载并校验。
