import {
  buildClipMarkdownPath,
  DEFAULT_CONFIG,
  getConfig,
  getDateParts,
  normalizeBasePath,
  saveConfig,
  validateConfig
} from "./shared.js";

const form = document.querySelector("#optionsForm");
const statusEl = document.querySelector("#status");
const testButton = document.querySelector("#testButton");
const resetButton = document.querySelector("#resetButton");
const pathPreview = document.querySelector("#pathPreview");

const fields = {
  token: document.querySelector("#token"),
  owner: document.querySelector("#owner"),
  repo: document.querySelector("#repo"),
  branch: document.querySelector("#branch"),
  basePath: document.querySelector("#basePath"),
  maxImageSizeMb: document.querySelector("#maxImageSizeMb"),
  maxVideoSizeMb: document.querySelector("#maxVideoSizeMb"),
  includeTitle: document.querySelector("#includeTitle"),
  includeSource: document.querySelector("#includeSource")
};

init();

async function init() {
  const config = await getConfig();
  fillForm(config);
  updatePathPreview();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const config = readForm();
  await saveConfig(config);

  const validation = validateConfig(config);
  if (!validation.ok) {
    setStatus(`设置已保存。剪存前还需要补全：${validation.message}`, "muted");
    return;
  }

  setStatus("设置已保存。", "success");
});

testButton.addEventListener("click", async () => {
  const config = readForm();
  const validation = validateConfig(config);
  if (!validation.ok) {
    setStatus(validation.message, "error");
    return;
  }

  setStatus("正在测试 GitHub 连接...", "muted");
  const response = await chrome.runtime.sendMessage({
    type: "TEST_GITHUB_CONFIG",
    config
  });

  if (!response?.ok) {
    setStatus(response?.error || "连接测试失败。", "error");
    return;
  }

  const privateLabel = response.result.private ? "私有仓库" : "公开仓库";
  setStatus(`连接成功：${response.result.fullName} (${privateLabel})。`, "success");
});

resetButton.addEventListener("click", () => {
  fillForm(DEFAULT_CONFIG);
  updatePathPreview();
  setStatus("已恢复默认值，保存后生效。", "muted");
});

fields.basePath.addEventListener("input", updatePathPreview);

function fillForm(config) {
  fields.token.value = config.token || "";
  fields.owner.value = config.owner || "";
  fields.repo.value = config.repo || "";
  fields.branch.value = config.branch || DEFAULT_CONFIG.branch;
  fields.basePath.value = config.basePath || DEFAULT_CONFIG.basePath;
  fields.maxImageSizeMb.value = config.maxImageSizeMb || DEFAULT_CONFIG.maxImageSizeMb;
  fields.maxVideoSizeMb.value = config.maxVideoSizeMb || DEFAULT_CONFIG.maxVideoSizeMb;
  fields.includeTitle.checked = Boolean(config.includeTitle);
  fields.includeSource.checked = Boolean(config.includeSource);
}

function readForm() {
  return {
    token: fields.token.value.trim(),
    owner: fields.owner.value.trim(),
    repo: fields.repo.value.trim(),
    branch: fields.branch.value.trim() || DEFAULT_CONFIG.branch,
    basePath: normalizeBasePath(fields.basePath.value || DEFAULT_CONFIG.basePath),
    maxImageSizeMb: Number(fields.maxImageSizeMb.value || DEFAULT_CONFIG.maxImageSizeMb),
    maxVideoSizeMb: Number(fields.maxVideoSizeMb.value || DEFAULT_CONFIG.maxVideoSizeMb),
    includeTitle: fields.includeTitle.checked,
    includeSource: fields.includeSource.checked
  };
}

function updatePathPreview() {
  const dateParts = getDateParts(new Date("2026-01-23T09:08:07"));
  const fileStem = `${dateParts.date}_${dateParts.timeCompact}${dateParts.millisecond}-a1b2c3d4-text`;
  pathPreview.textContent = buildClipMarkdownPath(fields.basePath.value || DEFAULT_CONFIG.basePath, dateParts, fileStem);
}

function setStatus(message, type) {
  statusEl.textContent = message;
  statusEl.dataset.type = type;
}
