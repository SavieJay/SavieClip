import { appUrl, classify, importPage } from "./classify.js";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "savieclip",
    title: "Make clips with SavieClip",
    contexts: ["link", "video", "page"],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const target = info.linkUrl || info.srcUrl || info.pageUrl || tab?.url || "";
  const result = classify(target);
  if (result.kind === "import") {
    chrome.tabs.create({ url: importPage(await appUrl(), result.url) });
  } else if (result.kind === "youtube") {
    // YouTube doesn't allow downloads by apps. Studio has a Download button for the channel's own videos.
    chrome.tabs.create({ url: result.studio });
  } else {
    chrome.action.openPopup?.();
  }
});
