import { fromBase64Utf8, toBase64Utf8 } from "./shared.js";

export class GitHubClient {
  constructor(config) {
    this.owner = config.owner.trim();
    this.repo = config.repo.trim();
    this.branch = config.branch.trim();
    this.token = config.token.trim();
    this.apiBase = `https://api.github.com/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`;
  }

  async getRepository() {
    return this.request(this.apiBase);
  }

  async getTextFile(path) {
    const data = await this.getContent(path);
    if (!data) return null;

    return {
      sha: data.sha,
      content: fromBase64Utf8(data.content || "")
    };
  }

  async putTextFile({ path, content, message, sha }) {
    return this.putBase64File({
      path,
      contentBase64: toBase64Utf8(content),
      message,
      sha
    });
  }

  async putBase64File({ path, contentBase64, message, sha }) {
    const body = {
      message,
      content: contentBase64,
      branch: this.branch
    };

    if (sha) body.sha = sha;

    return this.request(this.contentUrl(path), {
      method: "PUT",
      body: JSON.stringify(body)
    });
  }

  async getContent(path) {
    const url = `${this.contentUrl(path)}?ref=${encodeURIComponent(this.branch)}`;
    try {
      return await this.request(url);
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  }

  contentUrl(path) {
    return `${this.apiBase}/contents/${encodePath(path)}`;
  }

  async request(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.headers || {})
      }
    });

    const text = await response.text();
    const data = text ? safeJson(text) : null;

    if (!response.ok) {
      const message = data?.message || response.statusText || "GitHub request failed";
      const error = new Error(`GitHub API 错误：${response.status} ${message}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data;
  }
}

function encodePath(path) {
  return path
    .split("/")
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join("/");
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
