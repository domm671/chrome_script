# MissAV 视频下载工具

适用于浏览器用户脚本管理器的单文件工具。它识别播放器实际使用的媒体地址，可复制链接、选择 HLS 清晰度，并保存浏览器能读取的无加密视频。当前版本为 **2026.12.4.2**。

## 安装

1. 在 Chrome 或 Edge 安装 Tampermonkey，或在 Firefox 安装 Tampermonkey、Greasemonkey。Chromium 若提示用户脚本权限，可在扩展详情中启用 **允许运行用户脚本**。 [Tampermonkey 权限说明](https://www.tampermonkey.net/faq.php?locale=en&q=Q209)
2. 打开 [MissAV-video-download-tool.user.js](MissAV-video-download-tool.user.js)。在 GitHub 可点文件页的 **Raw** 进入安装入口。如果浏览器只显示源码，在脚本管理器中创建脚本，粘贴完整源码后保存。已有同名脚本时，直接替换旧版内容。 [Greasemonkey 安装说明](https://wiki.greasespot.net/Greasemonkey_Manual:Installing_Scripts)
3. 刷新视频页，开始播放后展开右下角的 **视频下载**。未看到来源时，点 **重新扫描**。

脚本无需构建或安装运行依赖。现有匹配域名为 `missav.ws`、`missav.live`、`missav.ai`、`missav123.com`、`missav.fans` 和 `missav.media`。

## 使用

| 来源 | 操作 |
| --- | --- |
| 视频直链、普通 Blob | 点击 **下载**。视频直链也可复制地址。 |
| HLS 点播 | 点击 **检查清单**。主清单列出清晰度，媒体清单可直接保存或复制。TS 保存为 `.ts`，带初始化段的 fMP4 保存为 `.mp4`。 |
| DASH 点播 | 点击 **检查清单**，再点击所需项目的 **下载轨道**。无加密 MP4 视频和音频轨道可分别保存为 `.mp4` 和 `.m4a`。 |
| MediaSource 或 iframe | 播放后重新扫描实际清单或直链。顶层页面可检查同源 iframe，跨域 iframe 需要管理器能在框架内独立运行脚本。 |

发现来源时会结合视频元素、播放器配置、Fetch、XHR 和浏览器资源记录。清单与分片校验通过后才提交保存。临时网络错误可重试，下载中可以取消。

## 大文件与常见问题

- **分片下载超过 512 MiB**。在支持磁盘暂存的浏览器中，HLS 和分片式 DASH 累计超过 32 MiB 后会按顺序写入磁盘，面板显示 **已写入磁盘**。暂存和最终文件可能分别占用磁盘空间。当前页面若无法使用站点存储，仍会使用最多 512 MiB 的内存，在支持站点存储的浏览器中打开 HTTPS 顶层播放器页可重新尝试。 [浏览器站点磁盘存储](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system)
- **直链或普通 Blob 超过 512 MiB**。这类文件与完整文件形式的 DASH 轨道仍使用内存保存。单个分片最多 512 MiB，单份清单最多 2 MiB，每个分片任务最多 8,000 个初始化段及媒体分片。
- **401、403、CORS 或加密提示**。下载请求省略 Cookie 和浏览器认证凭据，遇到拒绝访问或检测到内容保护时停止。浏览器拒绝读取跨域内容时，面板会提示网络或 CORS 问题。HLS 直播、使用外置音轨的 HLS 变体，以及多 Period 或直播 DASH 有格式限制。 [浏览器跨域规则](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)
- **404 或 410**。播放地址可能已失效。刷新并播放视频，再从面板中选择新发现的来源。

## 验证

运行以下命令可检查脚本语法，需要 Node.js。

~~~powershell
node --check ./MissAV-video-download-tool.user.js
~~~

本地 Chrome 回归测试覆盖动态播放器、同源 iframe、Blob、HLS 和 DASH。555.8 MiB 的 HLS 测试文件包含 550 个分片，逐段比对与源数据一致。另验证了取消和坏分片时的暂存文件清理。该版本也已通过实际播放器页面的下载验证。

## 来源与许可

本项目改自 Luuuucus、人民的勤务员维护的脚本，保留原作者署名和命名空间，按 MIT 许可分发。 [上游脚本](https://github.com/ChinaGodMan/UserScripts/blob/main/missav-m3u8-finder/missav-m3u8-finder.user.js) · [上游项目](https://github.com/ChinaGodMan/UserScripts/tree/main/missav-m3u8-finder) · [MIT 许可证](LICENSE)

## 推送到 GitHub

在 GitHub 创建空仓库后，从本项目目录运行以下命令。将示例地址替换为实际仓库地址。 [GitHub 导入本地项目说明](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)

~~~powershell
git remote add origin https://github.com/YOUR-ACCOUNT/chrome_script.git
git push -u origin main
~~~
