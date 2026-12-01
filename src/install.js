const bookmark = document.getElementById("drag-bookmark");
const copy = document.getElementById("copy-bookmark");
const status = document.getElementById("copy-status");
const textarea = document.getElementById("bookmark-code");
const code = bookmark.getAttribute("href");

bookmark.addEventListener("click", event => {
  event.preventDefault();
  status.textContent = "请把「朗读」拖到书签栏。安卓用户请选择「复制书签代码」。";
});
textarea.value = code;
copy.disabled = false;
copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(code);
    status.textContent = "已复制";
  } catch {
    textarea.hidden = false;
    textarea.focus();
    textarea.select();
    status.textContent = "请复制选中的代码";
  }
});
