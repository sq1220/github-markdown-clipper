let lastContextMedia = null;

document.addEventListener("contextmenu", (event) => {
  lastContextMedia = getMediaFromTarget(event.target);
}, true);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "GET_SELECTION_CONTEXT") {
    sendResponse({
      selectionText: getSelectedText(),
      title: document.title,
      url: location.href
    });
    return true;
  }

  if (message?.type === "GET_MEDIA_CONTEXT") {
    sendResponse(getMediaContext(message.mediaKind, message.fallbackSourceUrl));
    return true;
  }

  return false;
});

function getSelectedText() {
  const selection = window.getSelection();
  const text = selection?.toString() || "";
  return text.trim();
}

function getMediaContext(kind, fallbackSourceUrl) {
  const media = lastContextMedia?.kind === kind ? lastContextMedia : null;

  return {
    sourceUrl: media?.sourceUrl || fallbackSourceUrl || "",
    title: document.title,
    url: location.href
  };
}

function getMediaFromTarget(target) {
  if (!(target instanceof Element)) return null;

  const image = target.closest("img");
  if (image) {
    return {
      kind: "image",
      sourceUrl: image.currentSrc || image.src || ""
    };
  }

  const video = target.closest("video");
  if (video) {
    const sources = [
      video.currentSrc,
      video.src,
      ...Array.from(video.querySelectorAll("source[src]")).map((source) => source.src)
    ].filter(Boolean);

    return {
      kind: "video",
      sourceUrl: chooseDownloadableSource(sources)
    };
  }

  return null;
}

function chooseDownloadableSource(sources) {
  return sources.find((source) => !/^(blob|mediastream|filesystem):/i.test(source)) || sources[0] || "";
}
