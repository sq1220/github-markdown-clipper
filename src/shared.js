export const DEFAULT_CONFIG = {
  token: "",
  owner: "",
  repo: "",
  branch: "main",
  basePath: "clips",
  maxImageSizeMb: 10,
  maxVideoSizeMb: 50,
  includeTitle: true,
  includeSource: true
};

export async function getConfig() {
  const stored = await chrome.storage.local.get(DEFAULT_CONFIG);
  return normalizeConfig(stored);
}

export async function saveConfig(config) {
  await chrome.storage.local.set(normalizeConfig(config));
}

export function normalizeConfig(config) {
  return {
    token: String(config.token || "").trim(),
    owner: String(config.owner || "").trim(),
    repo: String(config.repo || "").trim(),
    branch: String(config.branch || DEFAULT_CONFIG.branch).trim(),
    basePath: normalizeBasePath(config.basePath || DEFAULT_CONFIG.basePath),
    maxImageSizeMb: Number(config.maxImageSizeMb || DEFAULT_CONFIG.maxImageSizeMb),
    maxVideoSizeMb: Number(config.maxVideoSizeMb || DEFAULT_CONFIG.maxVideoSizeMb),
    includeTitle: config.includeTitle !== false,
    includeSource: config.includeSource !== false
  };
}

export function validateConfig(config) {
  if (!config.token) return { ok: false, message: "GitHub Token 不能为空。" };
  if (!config.owner) return { ok: false, message: "Owner 不能为空。" };
  if (!config.repo) return { ok: false, message: "Repository 不能为空。" };
  if (!config.branch) return { ok: false, message: "Branch 不能为空。" };
  if (!Number.isFinite(config.maxImageSizeMb) || config.maxImageSizeMb <= 0) {
    return { ok: false, message: "图片大小上限必须大于 0。" };
  }
  if (!Number.isFinite(config.maxVideoSizeMb) || config.maxVideoSizeMb <= 0) {
    return { ok: false, message: "视频大小上限必须大于 0。" };
  }
  return { ok: true, message: "" };
}

export function normalizeBasePath(value) {
  return String(value || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\/{2,}/g, "/") || DEFAULT_CONFIG.basePath;
}

export function buildClipDirectory(basePath, dateParts) {
  const normalized = normalizeBasePath(basePath);
  return `${normalized}/${dateParts.year}/${dateParts.month}/${dateParts.day}`;
}

export function buildClipMarkdownPath(basePath, dateParts, fileStem) {
  return `${buildClipDirectory(basePath, dateParts)}/${fileStem}.md`;
}

export function getDateParts(date) {
  const year = String(date.getFullYear());
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hour = pad(date.getHours());
  const minute = pad(date.getMinutes());
  const second = pad(date.getSeconds());
  const millisecond = String(date.getMilliseconds()).padStart(3, "0");

  return {
    year,
    month,
    day,
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}:${second}`,
    timeCompact: `${hour}${minute}${second}`,
    millisecond
  };
}

export function createMarkdownDocument({
  kind,
  text,
  title,
  pageUrl,
  mediaMarkdownPath,
  mediaSourceUrl,
  config,
  now
}) {
  const parts = getDateParts(now);
  const label = labelForKind(kind);
  const lines = [`# ${parts.date} ${parts.time} ${label}`, ""];

  if (config.includeTitle && title) {
    lines.push(`**标题**：${escapeMarkdownInline(title)}`, "");
  }

  if (config.includeSource && pageUrl) {
    lines.push(`**来源**：${formatMarkdownLink(pageUrl, pageUrl)}`, "");
  }

  if (kind === "text") {
    lines.push("## 内容", "");
    lines.push("> " + String(text).replace(/\n/g, "\n> "), "");
  }

  if (kind === "image") {
    lines.push("## 图片", "");
    lines.push(`![clipped image](${encodeMarkdownPath(mediaMarkdownPath)})`, "");
    if (mediaSourceUrl) {
      lines.push(`**图片原始地址**：${formatMarkdownLink(mediaSourceUrl, mediaSourceUrl)}`, "");
    }
  }

  if (kind === "video") {
    lines.push("## 视频", "");
    lines.push(`**视频文件**：${formatMarkdownLink(filenameFromPath(mediaMarkdownPath), mediaMarkdownPath)}`, "");
    if (mediaSourceUrl) {
      lines.push(`**视频原始地址**：${formatMarkdownLink(mediaSourceUrl, mediaSourceUrl)}`, "");
    }
  }

  return lines.join("\n");
}

export function labelForKind(kind) {
  const labels = {
    image: "图片",
    text: "文字",
    video: "视频"
  };
  return labels[kind] || "剪存";
}

export function formatMarkdownLink(label, href) {
  return `[${escapeMarkdownInline(label)}](${encodeMarkdownUrl(href)})`;
}

export function escapeMarkdownInline(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/\n/g, " ");
}

export function encodeMarkdownPath(path) {
  return String(path || "")
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
}

export function encodeMarkdownUrl(url) {
  return String(url || "").replace(/\)/g, "%29").replace(/\s/g, "%20");
}

export function safeFilename(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function filenameFromPath(path) {
  return String(path || "").split("/").filter(Boolean).pop() || "file";
}

export function relativePath(fromFilePath, toFilePath) {
  const fromParts = fromFilePath.split("/").filter(Boolean);
  const toParts = toFilePath.split("/").filter(Boolean);
  fromParts.pop();

  while (fromParts.length && toParts.length && fromParts[0] === toParts[0]) {
    fromParts.shift();
    toParts.shift();
  }

  return [...fromParts.map(() => ".."), ...toParts].join("/") || ".";
}

export function toBase64Utf8(value) {
  const bytes = new TextEncoder().encode(String(value || ""));
  let binary = "";
  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

export function fromBase64Utf8(value) {
  const clean = String(value || "").replace(/\s/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return new TextDecoder().decode(bytes);
}

function pad(value) {
  return String(value).padStart(2, "0");
}
