# MissAV Video Download Tool

[简体中文](README.md) · English · [Script index](../README.en.md)

A single-file userscript that finds media URLs used by the player. It can copy source URLs, select HLS quality levels, and save supported unencrypted media that the browser can access. Current version is **2026.12.4.2**.

## Install

1. Install Tampermonkey in Chrome or Edge, or Tampermonkey or Greasemonkey in Firefox. If Chromium prompts for userscript permission, enable **Allow User Scripts** in the extension details. [Tampermonkey permission guide](https://www.tampermonkey.net/faq.php?locale=en&q=Q209)
2. Open [MissAV-video-download-tool.user.js](MissAV-video-download-tool.user.js) and select **Raw** on GitHub. If the browser only shows the source, paste the entire file into a new script in your userscript manager and save it. Replace the contents of the existing entry if you already have the script installed. [Greasemonkey installation guide](https://wiki.greasespot.net/Greasemonkey_Manual:Installing_Scripts)
3. Reload the video page, start playback, and open **视频下载** (Video Download) in the bottom-right corner. Select **重新扫描** (Rescan) if the list is empty.

The script runs directly in the userscript manager with no build step or runtime dependencies. It matches `missav.ws`, `missav.live`, `missav.ai`, `missav123.com`, `missav.fans`, and `missav.media`.

## Use

| Source | Action |
| --- | --- |
| Direct video URL or ordinary Blob | Select **下载** (Download). Direct video URLs can also be copied. |
| HLS on demand | Select **检查清单** (Check Manifest). Master playlists list quality levels. You can save a media playlist's video or copy its URL. MPEG-TS saves as `.ts` and fragmented MP4 with an initialization segment saves as `.mp4`. |
| DASH on demand | Select **检查清单** (Check Manifest), then **下载轨道** (Download Track) for the item you want. Unencrypted video and audio tracks can be saved separately as `.mp4` and `.m4a`. |
| MediaSource or an iframe | Start playback, then rescan for the underlying manifest or direct URL. The script can inspect same-origin frames. Cross-origin frames require the userscript manager to run the script inside the frame. |

The script checks video elements, player configuration, fetch and XHR activity, and browser resource records. It checks manifests and segments before handing the result to the browser. It retries transient network errors and lets you cancel in-progress downloads.

## Large files and troubleshooting

- **Segmented downloads over 512 MiB.** Where browser disk staging is available, HLS and segmented DASH switch to disk once the total exceeds 32 MiB. The panel shows **已写入磁盘** (Written to disk). Staging and the final download may each require disk space. When staging is unavailable, the download stays in memory with a 512 MiB limit. You can retry from a top-level HTTPS player page in a browser that allows site storage. [Browser disk storage](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system)
- **Direct links and ordinary Blobs over 512 MiB.** The 512 MiB memory limit applies to those downloads and to DASH tracks served as a single complete file. A single segment can be up to 512 MiB and each manifest up to 2 MiB. A segmented download can contain up to 8,000 initialization and media segments in total.
- **401, 403, CORS, or encryption messages.** Download requests omit cookies and browser authentication credentials. Downloads stop if the server denies access or the script detects content protection. A network or CORS message can indicate that the browser blocked access to a cross-origin response. HLS live playlists and variants with external audio, and live or multi-period DASH, have format limitations. [Browser CORS rules](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)
- **404 or 410.** The playback URL may have expired. Reload the page, start playback, and select a newly discovered source.

## Verification

Run the following command from this script's folder to check the userscript syntax. It requires Node.js.

~~~powershell
node --check ./MissAV-video-download-tool.user.js
~~~

Local tests in Chrome covered dynamic players, same-origin iframes, Blobs, HLS, and DASH. A 555.8 MiB HLS test download matched all 550 source segments byte for byte. Tests also confirmed temporary file cleanup after cancellation and invalid segments. This version has also been tested on a live player page.

## Attribution and license

Adapted from the userscript by Luuuucus and ChinaGodMan. This version retains the original author credit and namespace and is distributed under the MIT License. [Upstream script](https://github.com/ChinaGodMan/UserScripts/blob/main/missav-m3u8-finder/missav-m3u8-finder.user.js) · [Upstream project](https://github.com/ChinaGodMan/UserScripts/tree/main/missav-m3u8-finder) · [MIT License](LICENSE)
