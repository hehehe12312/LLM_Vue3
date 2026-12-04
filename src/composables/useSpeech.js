import { ref } from "vue";
import { streamSpeech } from "../api";
import { plainText } from "../markdown";

const speechMime = "audio/mpeg";

export function useSpeech(onError) {
  const speakingIndex = ref(-1);
  const speechLoading = ref(-1);
  let speechAbort = null;
  let speechAudio = null;
  let speechUrl = "";
  let speechEpoch = 0;

  function stopSpeech() {
    speechEpoch += 1;
    speechAbort?.abort();
    speechAbort = null;
    if (speechAudio) {
      speechAudio.pause();
      speechAudio.src = "";
      speechAudio = null;
    }
    if (speechUrl) {
      URL.revokeObjectURL(speechUrl);
      speechUrl = "";
    }
    speakingIndex.value = -1;
    speechLoading.value = -1;
  }

  function canStreamAudio() {
    return typeof MediaSource !== "undefined" && MediaSource.isTypeSupported(speechMime);
  }

  function report(error) {
    onError(error instanceof Error ? error.message : "朗读失败");
  }

  async function playSpeech(text, controller, index) {
    const epoch = speechEpoch;
    const still = () => epoch === speechEpoch && !controller.signal.aborted;
    const audio = new Audio();
    speechAudio = audio;
    audio.onended = () => {
      if (speechAudio === audio) stopSpeech();
    };

    if (!canStreamAudio()) {
      const chunks = [];
      await streamSpeech(text, controller.signal, (chunk) => chunks.push(chunk));
      if (!still()) return;
      if (!chunks.length) throw new Error("语音合成没有返回音频");
      const blob = new Blob(chunks, { type: speechMime });
      speechUrl = URL.createObjectURL(blob);
      audio.src = speechUrl;
      speechLoading.value = -1;
      speakingIndex.value = index;
      await audio.play();
      return;
    }

    const mediaSource = new MediaSource();
    speechUrl = URL.createObjectURL(mediaSource);
    audio.src = speechUrl;
    await new Promise((resolve, reject) => {
      mediaSource.addEventListener("sourceopen", resolve, { once: true });
      mediaSource.addEventListener("error", () => reject(new Error("无法播放音频")), { once: true });
    });
    if (!still()) return;

    const sourceBuffer = mediaSource.addSourceBuffer(speechMime);
    sourceBuffer.mode = "sequence";
    const pending = [];
    let received = false;
    let started = false;

    const appendNext = () => {
      if (!still() || sourceBuffer.updating || pending.length === 0) return;
      sourceBuffer.appendBuffer(pending.shift());
    };
    const maybePlay = () => {
      if (started || !still() || !sourceBuffer.buffered.length) return;
      started = true;
      speechLoading.value = -1;
      speakingIndex.value = index;
      audio.play().catch((error) => {
        if (!still() || error?.name === "AbortError") return;
        report(error);
        stopSpeech();
      });
    };

    sourceBuffer.addEventListener("updateend", () => {
      if (!still()) return;
      appendNext();
      maybePlay();
    });

    await streamSpeech(text, controller.signal, (chunk) => {
      received = true;
      pending.push(chunk);
      appendNext();
    });
    if (!still()) return;
    await new Promise((resolve) => {
      const check = () => {
        if (sourceBuffer.updating || pending.length > 0) return;
        sourceBuffer.removeEventListener("updateend", check);
        resolve();
      };
      sourceBuffer.addEventListener("updateend", check);
      check();
    });
    if (!still()) return;
    if (mediaSource.readyState === "open") mediaSource.endOfStream();
    maybePlay();
    if (!started || !received) throw new Error("语音合成没有返回音频");
  }

  async function toggleSpeech(text, index) {
    if (speakingIndex.value === index || speechLoading.value === index) {
      stopSpeech();
      return;
    }
    stopSpeech();
    const spoken = plainText(text);
    if (!spoken) return;
    const controller = new AbortController();
    speechAbort = controller;
    speechLoading.value = index;
    try {
      await playSpeech(spoken, controller, index);
    } catch (error) {
      if (controller.signal.aborted || error?.name === "AbortError") return;
      report(error);
      stopSpeech();
    }
  }

  return { speakingIndex, speechLoading, toggleSpeech, stopSpeech };
}
