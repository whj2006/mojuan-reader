import { applySpeechLanguage } from "./speech-language.js";

export function narration({ play, stop, rate, language, autoplay, status, onNext, body }) {
  const synth = globalThis.speechSynthesis;
  const Utterance = globalThis.SpeechSynthesisUtterance;
  let mode = "idle";
  let queue = [];
  let index = 0;
  let current;
  let marked;

  function message(text = "") {
    status.textContent = text;
    status.hidden = !text;
  }

  function showMode(value) {
    mode = value;
    play.textContent = value === "playing" ? "暂停" : value === "paused" ? "继续朗读" : "开始朗读";
    stop.disabled = value === "idle";
  }

  function reset() {
    const shouldCancel = Boolean(current);
    current = null;
    if (shouldCancel) synth.cancel();
    queue = [];
    index = 0;
    marked?.removeAttribute("data-speaking");
    marked = null;
    showMode("idle");
    message();
  }

  function speak() {
    const part = queue[index];
    if (!part) {
      reset();
      if (autoplay.checked && onNext()) return;
      message("本章朗读完毕。");
      return;
    }
    const { paragraph, text } = part;
    if (marked !== paragraph) {
      marked?.removeAttribute("data-speaking");
      marked = paragraph;
      marked.setAttribute("data-speaking", "");
      marked.scrollIntoView({ block: "nearest" });
    }
    const job = new Utterance(text);
    current = job;
    applySpeechLanguage(job, synth, language.value);
    job.rate = Number(rate.value);
    job.onend = () => {
      if (current !== job) return;
      current = null;
      index++;
      speak();
    };
    job.onerror = event => {
      if (current !== job) return;
      current = null;
      showMode("paused");
      message(event.error === "not-allowed" ? "请点击「继续朗读」启用声音。" : "无法播放，请检查设备是否启用了所选语言的语音。");
    };
    synth.speak(job);
  }

  function start() {
    if (!synth || !Utterance) {
      message("当前浏览器不支持朗读，可以继续阅读正文。");
      return;
    }
    if (!queue.length) {
      queue = Array.from(body.querySelectorAll("p")).flatMap(paragraph => {
        const sentences = paragraph.textContent.match(/[^。！？!?]+[。！？!?]*|[。！？!?]+/gu) ?? [];
        return sentences.flatMap(sentence => (sentence.match(/.{1,115}/gu) ?? []).map(text => ({ paragraph, text })));
      });
      index = 0;
    }
    message();
    showMode("playing");
    speak();
  }

  play.addEventListener("click", () => {
    if (mode === "playing") {
      current = null;
      synth.cancel();
      showMode("paused");
    } else start();
  });
  stop.addEventListener("click", reset);
  addEventListener("pagehide", reset);
  return { start, reset, playing: () => mode === "playing" };
}
