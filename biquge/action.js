chrome.action.onClicked.addListener(async tab => {
  if (!tab.id || !tab.url) return;
  const url = new URL(tab.url);
  if (!/^https?:$/.test(url.protocol) || !/^(?:www\.)?biquge\.tw$/.test(url.hostname)) {
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    await chrome.action.setTitle({ tabId: tab.id, title: "请先打开笔趣阁的章节页面" });
    return;
  }
  await chrome.action.setBadgeText({ tabId: tab.id, text: "" });
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["read.js"] });
  } catch {
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    await chrome.action.setTitle({ tabId: tab.id, title: "无法打开阅读模式，请刷新章节后再试" });
  }
});
