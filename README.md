# Chrome 浏览器脚本合集

简体中文 · [English](README.en.md)

这里收录通过 Tampermonkey 等用户脚本管理器安装的浏览器脚本。每个脚本位于独立文件夹，安装方法、适用网站、功能限制和许可证以各自目录的说明为准。

## 脚本目录

| 脚本 | 功能 | 说明 |
| --- | --- | --- |
| MissAV Video Download Tool | 从播放器识别视频来源，复制链接并保存支持的无加密媒体。 | [中文](MissAV-video-download-tool/README.md) · [English](MissAV-video-download-tool/README.en.md) |

## 安装脚本

1. 在 Chrome 或 Edge 装好支持用户脚本的扩展，例如 Tampermonkey。
2. 从上表进入所需脚本的说明，打开对应的 `.user.js` 文件。在 GitHub 文件页点 **Raw**。若浏览器只显示源码，在用户脚本管理器中新建脚本，粘贴完整源码后保存。
3. 刷新脚本说明中列出的目标网页，按该脚本的使用步骤操作。

## 目录结构

~~~text
chrome_script/
├── README.md                         中文目录
├── README.en.md                      英文目录
└── MissAV-video-download-tool/
    ├── MissAV-video-download-tool.user.js
    ├── README.md                     中文说明
    ├── README.en.md                  英文说明
    └── LICENSE
~~~

添加脚本时，在仓库根目录新建同名文件夹，放入 `.user.js`、中文 `README.md`、英文 `README.en.md` 和适用的许可证，再把该脚本加入根目录的两份索引。

## 推送到 GitHub

在 GitHub 创建空仓库后，从本项目目录运行以下命令。将示例地址替换为实际仓库地址。 [GitHub 导入本地项目说明](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)

~~~powershell
git remote add origin https://github.com/YOUR-ACCOUNT/chrome_script.git
git push -u origin main
~~~
