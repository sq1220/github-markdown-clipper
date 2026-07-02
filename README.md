# GitHub Markdown Clipper

Chrome Manifest V3 extension for clipping selected text, images, and videos into a private GitHub repository as timestamped Markdown files.

## Features

- Right-click selected text and save it to GitHub.
- Right-click an image and upload it into the repository, then create a Markdown file that references it.
- Right-click a video and upload direct video files such as `mp4` or `webm`.
- Create one Markdown file per clip by local time: `clips/YYYY/MM/DD/YYYY-MM-DD_HHMMSSmmm-xxxxxxxx-kind.md`.
- Store images and videos in the same folder as their Markdown file.
- Use a GitHub personal access token stored in `chrome.storage.local`.

## Install locally

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click Load unpacked.
4. Select this folder: `github-markdown-clipper`.
5. Open the extension options page and save your GitHub settings.

No build step or dependency installation is required.

## Project structure

```text
github-markdown-clipper/
├── manifest.json       # Chrome extension manifest
├── popup.html          # Toolbar popup
├── options.html        # GitHub configuration page
├── src/                # Extension JavaScript
└── styles/             # Popup and options page styles
```

## GitHub token

Recommended token:

- Fine-grained personal access token.
- Repository access: only the target private repository.
- Permissions:
  - Contents: Read and write.
  - Metadata: Read.

Classic tokens also work if they have the `repo` scope, but that grants broader access.

## Usage

1. Select text on a web page, right-click, then choose "剪存选中文字到 GitHub".
2. Right-click an image, then choose "剪存图片到 GitHub".
3. Right-click a video, then choose "剪存视频到 GitHub".
4. You can also open the popup and click "剪存选中文字" for the active tab selection.

Each clip creates a new Markdown file. Example:

```md
# 2026-01-23 09:08:07 文字

**标题**：Example Page

**来源**：[https://example.com](https://example.com)

## 内容

> Selected text...
```

## Notes

- Token storage is local to Chrome, but it is still a sensitive secret. Keep the token narrowly scoped and rotate it if exposed.
- Some pages such as `chrome://` pages cannot be read by content scripts.
- Some images may fail to download if the source blocks extension requests or requires a short-lived session.
- The default video size limit is 50 MB because GitHub is not a good place for large binary video files.
- Videos backed by temporary `blob:`, `mediastream:`, DRM, or segmented streaming URLs cannot be merged into a video file by this extension. Direct downloadable video URLs are supported.
