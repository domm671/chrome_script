# Chrome Userscript Collection

[简体中文](README.md) · English

This repository collects browser userscripts that can be installed with Tampermonkey and other userscript managers. Each script has its own folder with installation instructions, supported sites, limitations, and license information.

## Script index

| Script | What it does | Documentation |
| --- | --- | --- |
| MissAV Video Download Tool | Finds media sources used by the player, copies their URLs, and saves supported unencrypted media. | [中文](MissAV-video-download-tool/README.md) · [English](MissAV-video-download-tool/README.en.md) |

## Install a script

1. Install a userscript manager such as Tampermonkey in Chrome or Edge.
2. Open the documentation for the script you want and follow its link to the `.user.js` file. On GitHub, select **Raw**. If the browser only shows the source, create a script in your userscript manager and paste in the entire file.
3. Reload one of the pages listed in the script's documentation and follow its usage instructions.

## Repository layout

~~~text
chrome_script/
├── README.md                         Chinese index
├── README.en.md                      English index
└── MissAV-video-download-tool/
    ├── MissAV-video-download-tool.user.js
    ├── README.md                     Chinese documentation
    ├── README.en.md                  English documentation
    └── LICENSE
~~~

To add a script, create a folder named after it at the repository root. Add the `.user.js` file, a Chinese `README.md`, an English `README.en.md`, and the applicable license. Then add the script to both root indexes.

## Push to GitHub

Create an empty repository on GitHub, then run these commands from the local repository root. Replace the example URL with your repository URL. [GitHub guide to importing local code](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)

~~~powershell
git remote add origin https://github.com/YOUR-ACCOUNT/chrome_script.git
git push -u origin main
~~~
