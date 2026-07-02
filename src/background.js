import {
  buildClipDirectory,
  buildClipMarkdownPath,
  createMarkdownDocument,
  DEFAULT_CONFIG,
  getConfig,
  getDateParts,
  labelForKind,
  relativePath,
  safeFilename,
  validateConfig
} from "./shared.js";
import { GitHubClient } from "./github-client.js";

const MENU_SELECTION = "clip-selection-to-github-markdown";
const MENU_IMAGE = "clip-image-to-github-markdown";
const MENU_VIDEO = "clip-video-to-github-markdown";

chrome.runtime.onInstalled.addListener(() => {
  setupContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenus();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;

  if (info.menuItemId === MENU_SELECTION) {
    runClip(tab, { kind: "text", fallbackText: info.selectionText || "", frameId: info.frameId });
  }

  if (info.menuItemId === MENU_IMAGE) {
    runClip(tab, { kind: "image", sourceUrl: info.srcUrl || "", frameId: info.frameId });
  }

  if (info.menuItemId === MENU_VIDEO) {
    runClip(tab, { kind: "video", sourceUrl: info.srcUrl || "", frameId: info.frameId });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "CLIP_SELECTION_FROM_POPUP") {
    clipActiveTabSelection()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: toMessage(error) }));
    return true;
  }

  if (message?.type === "TEST_GITHUB_CONFIG") {
    testGitHubConfig(message.config)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: toMessage(error) }));
    return true;
  }

  return false;
});

async function setupContextMenus() {
  await removeAllContextMenus();

  chrome.contextMenus.create({
    id: MENU_SELECTION,
    title: "剪存选中文字到 GitHub",
    contexts: ["selection"]
  });

  chrome.contextMenus.create({
    id: MENU_IMAGE,
    title: "剪存图片到 GitHub",
    contexts: ["image"]
  });

  chrome.contextMenus.create({
    id: MENU_VIDEO,
    title: "剪存视频到 GitHub",
    contexts: ["video"]
  });
}

function removeAllContextMenus() {
  return new Promise((resolve) => chrome.contextMenus.removeAll(resolve));
}

async function clipActiveTabSelection() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("没有找到当前标签页。");
  return runClip(tab, { kind: "text", fallbackText: "" });
}

async function runClip(tab, clipRequest) {
  try {
    const result = await clipToGitHub(tab, clipRequest);
    await setActionBadge(tab.id, "OK", "#157347");
    return result;
  } catch (error) {
    await setActionBadge(tab.id, "ERR", "#b42318");
    throw error;
  }
}

async function clipToGitHub(tab, clipRequest) {
  const config = await getConfig();
  const validation = validateConfig(config);
  if (!validation.ok) {
    throw new Error(`${validation.message} 请先打开扩展设置。`);
  }

  const client = new GitHubClient(config);
  const now = new Date();
  const targets = createClipTargets(config, clipRequest.kind, now);
  const pageContext = await getPageContext(tab, clipRequest.fallbackText, clipRequest.frameId);

  if (clipRequest.kind === "text") {
    const selectedText = (pageContext.selectionText || clipRequest.fallbackText || "").trim();
    if (!selectedText) {
      throw new Error("没有读取到选中文字。请先在网页中选中文字，再点击剪存。");
    }

    const document = createMarkdownDocument({
      kind: "text",
      text: selectedText,
      title: pageContext.title || tab.title || "",
      pageUrl: pageContext.url || tab.url || "",
      mediaMarkdownPath: "",
      mediaSourceUrl: "",
      config,
      now
    });

    await writeMarkdownFile(client, targets.markdownPath, document, clipRequest.kind);
    return { path: targets.markdownPath, kind: "text" };
  }

  if (clipRequest.kind === "image" || clipRequest.kind === "video") {
    const mediaContext = await getMediaContext(tab, clipRequest.kind, clipRequest.sourceUrl, clipRequest.frameId);
    const sourceUrl = mediaContext.sourceUrl || clipRequest.sourceUrl || "";
    const uploaded = await uploadMedia(client, sourceUrl, config, targets, clipRequest.kind);
    const markdownMediaPath = relativePath(targets.markdownPath, uploaded.path);

    const document = createMarkdownDocument({
      kind: clipRequest.kind,
      text: "",
      title: mediaContext.title || pageContext.title || tab.title || "",
      pageUrl: mediaContext.url || pageContext.url || tab.url || "",
      mediaMarkdownPath: markdownMediaPath,
      mediaSourceUrl: sourceUrl,
      config,
      now
    });

    await writeMarkdownFile(client, targets.markdownPath, document, clipRequest.kind);
    return {
      path: targets.markdownPath,
      mediaPath: uploaded.path,
      kind: clipRequest.kind
    };
  }

  throw new Error("未知的剪存类型。");
}

function createClipTargets(config, kind, now) {
  const dateParts = getDateParts(now);
  const directory = buildClipDirectory(config.basePath, dateParts);
  const fileStem = buildClipFileStem(kind, dateParts);

  return {
    directory,
    fileStem,
    markdownPath: buildClipMarkdownPath(config.basePath, dateParts, fileStem)
  };
}

function buildClipFileStem(kind, dateParts) {
  const unique = crypto.randomUUID().slice(0, 8);
  return `${dateParts.date}_${dateParts.timeCompact}${dateParts.millisecond}-${unique}-${kind}`;
}

async function writeMarkdownFile(client, path, content, kind) {
  await client.putTextFile({
    path,
    content: content.endsWith("\n") ? content : `${content}\n`,
    message: `Add clipped ${labelForKind(kind)} ${path}`,
    sha: null
  });
}

async function uploadMedia(client, sourceUrl, config, targets, kind) {
  const label = labelForKind(kind);
  assertDownloadableMediaUrl(sourceUrl, label);

  const maxSizeMb = kind === "video"
    ? config.maxVideoSizeMb || DEFAULT_CONFIG.maxVideoSizeMb
    : config.maxImageSizeMb || DEFAULT_CONFIG.maxImageSizeMb;
  const media = await downloadMedia(sourceUrl, maxSizeMb, label);
  const filename = buildMediaFilename(sourceUrl, media.mimeType, targets.fileStem, kind);
  const mediaPath = `${targets.directory}/${filename}`;

  await client.putBase64File({
    path: mediaPath,
    contentBase64: media.base64,
    message: `Add clipped ${label} ${filename}`,
    sha: null
  });

  return { path: mediaPath };
}

function assertDownloadableMediaUrl(sourceUrl, label) {
  if (!sourceUrl) {
    throw new Error(`没有读取到${label}地址。`);
  }

  if (/^(blob|mediastream|filesystem):/i.test(sourceUrl)) {
    throw new Error(`这个${label}是网页临时流地址，无法直接下载为文件。请尝试右键真实的 mp4/webm 图片或视频地址。`);
  }
}

async function downloadMedia(sourceUrl, maxSizeMb, label) {
  let response;

  try {
    response = await fetch(sourceUrl, { credentials: "include" });
  } catch (error) {
    throw new Error(`${label}下载失败：${error?.message || "网络请求失败"}`);
  }

  if (!response.ok) {
    throw new Error(`${label}下载失败：HTTP ${response.status}`);
  }

  const blob = await response.blob();
  const limitBytes = Number(maxSizeMb) * 1024 * 1024;
  if (blob.size > limitBytes) {
    throw new Error(`${label}大小超过 ${maxSizeMb} MB 上限。`);
  }

  const arrayBuffer = await blob.arrayBuffer();
  return {
    base64: arrayBufferToBase64(arrayBuffer),
    mimeType: blob.type || response.headers.get("content-type") || "application/octet-stream"
  };
}

function buildMediaFilename(sourceUrl, mimeType, fileStem, kind) {
  const urlName = extractUrlFilename(sourceUrl, kind);
  const extension = extensionFromMime(mimeType) || extensionFromFilename(urlName) || defaultExtensionForKind(kind);
  const stem = safeFilename(urlName.replace(/\.[a-z0-9]{2,6}$/i, "")) || kind;
  return `${fileStem}-${stem}.${extension}`;
}

function extractUrlFilename(sourceUrl, kind) {
  try {
    if (sourceUrl.startsWith("data:")) return `embedded-${kind}`;
    const url = new URL(sourceUrl);
    const last = url.pathname.split("/").filter(Boolean).pop();
    return decodeURIComponent(last || kind);
  } catch {
    return kind;
  }
}

function extensionFromMime(mimeType) {
  const clean = (mimeType || "").split(";")[0].trim().toLowerCase();
  const map = {
    "image/avif": "avif",
    "image/bmp": "bmp",
    "image/gif": "gif",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/svg+xml": "svg",
    "image/webp": "webp",
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "video/ogg": "ogv",
    "video/webm": "webm",
    "application/ogg": "ogv"
  };
  return map[clean] || "";
}

function extensionFromFilename(filename) {
  const match = /\.([a-z0-9]{2,6})$/i.exec(filename || "");
  return match ? match[1].toLowerCase() : "";
}

function defaultExtensionForKind(kind) {
  return kind === "video" ? "mp4" : "bin";
}

function arrayBufferToBase64(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  let binary = "";
  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

async function getPageContext(tab, fallbackText, frameId) {
  const fallback = {
    selectionText: fallbackText || "",
    title: tab?.title || "",
    url: tab?.url || ""
  };

  if (!tab?.id || !canReadTab(tab.url)) {
    return fallback;
  }

  try {
    const response = await sendTabMessage(tab.id, { type: "GET_SELECTION_CONTEXT" }, frameId);
    return {
      selectionText: response?.selectionText || fallback.selectionText,
      title: response?.title || fallback.title,
      url: response?.url || fallback.url
    };
  } catch {
    return fallback;
  }
}

async function getMediaContext(tab, kind, fallbackSourceUrl, frameId) {
  const fallback = {
    sourceUrl: fallbackSourceUrl || "",
    title: tab?.title || "",
    url: tab?.url || ""
  };

  if (!tab?.id || !canReadTab(tab.url)) {
    return fallback;
  }

  try {
    const response = await sendTabMessage(tab.id, {
      type: "GET_MEDIA_CONTEXT",
      mediaKind: kind,
      fallbackSourceUrl
    }, frameId);

    return {
      sourceUrl: response?.sourceUrl || fallback.sourceUrl,
      title: response?.title || fallback.title,
      url: response?.url || fallback.url
    };
  } catch {
    return fallback;
  }
}

function sendTabMessage(tabId, message, frameId) {
  const options = Number.isInteger(frameId) && frameId >= 0 ? { frameId } : undefined;
  return chrome.tabs.sendMessage(tabId, message, options);
}

function canReadTab(url = "") {
  return /^https?:\/\//i.test(url) || /^file:\/\//i.test(url);
}

async function testGitHubConfig(configOverride) {
  const stored = await getConfig();
  const config = { ...stored, ...configOverride };
  const validation = validateConfig(config);
  if (!validation.ok) throw new Error(validation.message);

  const client = new GitHubClient(config);
  const repo = await client.getRepository();
  return {
    fullName: repo.full_name,
    private: repo.private,
    defaultBranch: repo.default_branch
  };
}

async function setActionBadge(tabId, text, color) {
  if (!tabId) return;

  await chrome.action.setBadgeBackgroundColor({ tabId, color });
  await chrome.action.setBadgeText({ tabId, text });

  setTimeout(() => {
    chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
  }, 3500);
}

function toMessage(error) {
  return error?.message || String(error);
}
