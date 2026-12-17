# MissAV Video Download Tool

[简体中文](README.md) · English · [Script index](../README.en.md)

A single-file userscript that finds media URLs used by the player. It can copy source URLs, select HLS quality levels, and save supported unencrypted media that the browser can access. Current version is **2026.12.17.2**.

## Install

1. Install Tampermonkey in Chrome or Edge, or Tampermonkey or Greasemonkey in Firefox. If Chromium prompts for userscript permission, enable **Allow User Scripts** in the extension details. [Tampermonkey permission guide](https://www.tampermonkey.net/faq.php?locale=en&q=Q209)
2. Open [MissAV-video-download-tool.user.js](MissAV-video-download-tool.user.js) and select **Raw** on GitHub. If the browser only shows the source, paste the entire file into a new script in your userscript manager and save it. Replace the contents of the existing entry if you already have the script installed. [Greasemonkey installation guide](https://wiki.greasespot.net/Greasemonkey_Manual:Installing_Scripts)
3. Reload the video page, start playback, and open **视频下载** (Video Download) in the bottom-right corner. Select **重新扫描** (Rescan) if the list is empty.

The script runs directly in the userscript manager with no build step or runtime dependencies. It matches `missav.ws`, `missav.live`, `missav.ai`, `missav123.com`, `missav.fans`, and `missav.media`.

## Use

| Source | Action |
| --- | --- |
| Direct video URL or ordinary Blob | Select **下载** (Download). Direct video URLs can also be copied. |
| HLS on demand | Select **检查清单** (Check Manifest). If quality levels appear, select **检查变体** (Check Variant) under the one you want. Where the file picker is available, select **选择路径并下载** (Choose Location and Download) in the media playlist entry. MPEG-TS saves as `.ts` and fragmented MP4 as `.mp4`. |
| DASH on demand | Select **检查清单** (Check Manifest), then **选择路径并下载轨道** (Choose Location and Download Track) for the track you want. Unencrypted video and audio tracks can be saved separately as `.mp4` and `.m4a`. |
| MediaSource or an iframe | Start playback, then rescan for the underlying manifest or direct URL. The script can inspect same-origin frames. Cross-origin frames require the userscript manager to run the script inside the frame. |

The script checks video elements, player configuration, fetch and XHR activity, and browser resource records. It checks manifests and segments before handing the result to the browser. It retries transient network errors and lets you cancel in-progress downloads.

While a download is in progress, closing, reloading, or leaving the player page triggers the browser's confirmation dialog. Choose to stay on the page to continue the download. The script removes the prompt after the download completes, fails, or is canceled. The browser supplies the dialog text. [Browser confirmation dialog details](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event)

## Large files and troubleshooting

- **Save large HLS and segmented DASH files.** Where Chrome or Edge can show the file picker, choose a destination first. The script then writes segments to the selected file in playlist order. The panel displays **已保存** (Saved) after validation and commit. A failure or cancellation aborts the write. [Chrome local-file saving guide](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)
- **Old staging files and compatibility mode.** After a direct save succeeds, the script removes its staging files for the current site that are at least 24 hours old. Older script versions may still be reading more recent files. Where the file picker is unavailable, use **下载** (Download) or **下载轨道** (Download Track). This mode attempts to stage segmented downloads in browser disk storage after 32 MiB. Without browser storage, it uses memory up to 512 MiB. [Browser disk storage](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system)
- **Direct links and ordinary Blobs over 512 MiB.** The 512 MiB memory limit applies to those downloads and to DASH tracks served as a single complete file. A single segment can be up to 512 MiB and each manifest up to 2 MiB. A segmented download can contain up to 8,000 initialization and media segments in total.
- **401, 403, CORS, or encryption messages.** Download requests omit cookies and browser authentication credentials. Downloads stop if the server denies access or the script detects content protection. A network or CORS message can indicate that the browser blocked access to a cross-origin response. HLS live playlists and variants with external audio, and live or multi-period DASH, have format limitations. [Browser CORS rules](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)
- **404 or 410.** The playback URL may have expired. Reload the page, start playback, and select a newly discovered source.

## Verification

Run the following command from this script's folder to check the userscript syntax. It requires Node.js.

~~~powershell
node --check ./MissAV-video-download-tool.user.js
~~~

Local tests in Chrome covered dynamic players, same-origin iframes, Blobs, HLS, and DASH. Tests simulated the file selection and used Chrome's file writer to verify all 550 segments of a 555.8 MiB HLS file byte for byte. They also checked post-commit cleanup and confirmed that an existing destination retained its contents after cancellation or an invalid segment.

## Attribution and license

Adapted from the userscript by Luuuucus and ChinaGodMan. This version retains the original author credit and namespace and is distributed under the MIT License. [Upstream script](https://github.com/ChinaGodMan/UserScripts/blob/main/missav-m3u8-finder/missav-m3u8-finder.user.js) · [Upstream project](https://github.com/ChinaGodMan/UserScripts/tree/main/missav-m3u8-finder) · [MIT License](LICENSE)
