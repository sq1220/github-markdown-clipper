import { getConfig, validateConfig } from "./shared.js";

const repoStatus = document.querySelector("#repoStatus");
const clipSelection = document.querySelector("#clipSelection");
const openOptions = document.querySelector("#openOptions");
const statusEl = document.querySelector("#status");

init();

async function init() {
  const config = await getConfig();
  const validation = validateConfig(config);

  if (!validation.ok) {
    repoStatus.textContent = "尚未完成 GitHub 设置";
    clipSelection.disabled = true;
    setStatus("先打开设置并保存 token、owner 和仓库名。", "muted");
    return;
  }

  repoStatus.textContent = `${config.owner}/${config.repo} · ${config.branch}`;
}

clipSelection.addEventListener("click", async () => {
  clipSelection.disabled = true;
  setStatus("正在剪存选中文字...", "muted");

  const response = await chrome.runtime.sendMessage({ type: "CLIP_SELECTION_FROM_POPUP" });
  clipSelection.disabled = false;

  if (!response?.ok) {
    setStatus(response?.error || "剪存失败。", "error");
    return;
  }

  setStatus(`已写入 ${response.result.path}`, "success");
});

openOptions.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

function setStatus(message, type) {
  statusEl.textContent = message;
  statusEl.dataset.type = type;
}
