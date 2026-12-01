const narrationLanguages = [
  ["zh-CN", "普通话"],
  ["es-ES", "西班牙语"],
  ["en-US", "英语"],
  ["ca-ES", "加泰罗尼亚语"],
  ["fr-FR", "法语"],
  ["de-DE", "德语"],
  ["it-IT", "意大利语"],
  ["pt-BR", "葡萄牙语"],
  ["ja-JP", "日语"],
  ["ko-KR", "韩语"]
];

export function configureSpeechLanguage(select, saved, remember) {
  select.replaceChildren(...narrationLanguages.map(([value, label]) => new Option(label, value)));
  if (narrationLanguages.some(([value]) => value === saved)) select.value = saved;
  select.addEventListener("change", () => remember(select.value));
}

export function applySpeechLanguage(utterance, synthesis, requested) {
  const language = requested || narrationLanguages[0][0];
  const base = language.split("-")[0];
  const voices = synthesis.getVoices();
  const normalized = voice => voice.lang.replaceAll("_", "-").toLowerCase();
  const matching = voices.filter(voice => {
    const tag = normalized(voice);
    if (base === "zh") {
      return /^(?:cmn(?:-|$)|zh(?:$|-(?:cn|tw|sg|hans|hant)(?:-|$)))/i.test(tag) &&
        !/cantonese|粤语|粵語/i.test(voice.name);
    }
    return tag.split("-")[0] === base;
  });
  const selected = matching.find(voice => normalized(voice) === language.toLowerCase()) ?? matching[0];
  utterance.lang = selected?.lang || language;
  if (selected) utterance.voice = selected;
}
