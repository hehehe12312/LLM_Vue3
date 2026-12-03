<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, toRefs, watch } from "vue";
import { ChatDotRound, Check, CopyDocument, Delete, Headset, Promotion, VideoPause } from "@element-plus/icons-vue";
import { fetchHealth, searchKnowledge, streamChat, streamSpeech, uploadKnowledge } from "./api";
import { plainText, renderMarkdown } from "./markdown";
import { createSession, loadSessions, saveSessions, titleFrom } from "./sessions";

const tab = ref("chat");
const ready = ref(null);
const healthError = ref("");
const sessions = ref(loadSessions());
const currentId = ref(sessions.value[0].session_id);
const draft = ref("");
const sending = ref(false);
const chatError = ref("");

const query = ref("");
const resultLimit = ref(8);
const hits = ref([]);
const searching = ref(false);
const searchError = ref("");

const uploading = ref(false);
const uploadMessage = ref("");

const state = reactive({
  circleUrl: "https://cube.elemecdn.com/3/7c/3ea6beec64369c2642b92c6726f1epng.png",
  squareUrl: "https://cube.elemecdn.com/9/c2/f0ee8a3c7c9638a54940382568c9dpng.png",
  sizeList: ["small", "", "large"],
});
const { circleUrl, squareUrl, sizeList } = toRefs(state);

const current = computed(() => sessions.value.find((item) => item.session_id === currentId.value));
const messagePane = ref(null);
const copiedIndex = ref(-1);
const speakingIndex = ref(-1);
const speechLoading = ref(-1);
let speechAbort = null;
let speechAudio = null;
let speechUrl = "";
let speechEpoch = 0;
const speechMime = "audio/mpeg";
let activeChat = null;
let stickToBottom = true;
let scrollFrame = 0;
let paneObserver = null;
const stickThreshold = 48;

function stopChat() {
  activeChat?.abort();
}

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
      chatError.value = error instanceof Error ? error.message : "朗读失败";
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
    chatError.value = error instanceof Error ? error.message : "朗读失败";
    stopSpeech();
  }
}

async function copyMarkdown(text, index) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  copiedIndex.value = index;
  window.setTimeout(() => {
    if (copiedIndex.value === index) copiedIndex.value = -1;
  }, 1500);
}

function scheduleScrollToBottom() {
  if (scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    const pane = messagePane.value;
    if (!pane || !stickToBottom) return;
    pane.scrollTop = pane.scrollHeight;
  });
}

function pinToBottom() {
  stickToBottom = true;
  scheduleScrollToBottom();
}

function onPaneScroll() {
  const pane = messagePane.value;
  if (!pane) return;
  const distance = pane.scrollHeight - pane.scrollTop - pane.clientHeight;
  stickToBottom = distance <= stickThreshold;
}

function unbindPane(pane) {
  paneObserver?.disconnect();
  paneObserver = null;
  pane?.removeEventListener("scroll", onPaneScroll);
}

watch(messagePane, (pane, previous) => {
  if (previous && previous !== pane) previous.removeEventListener("scroll", onPaneScroll);
  paneObserver?.disconnect();
  paneObserver = null;
  if (!pane) return;
  paneObserver = new MutationObserver(() => {
    if (stickToBottom) scheduleScrollToBottom();
  });
  paneObserver.observe(pane, { childList: true, subtree: true, characterData: true });
  pane.addEventListener("scroll", onPaneScroll, { passive: true });
  pinToBottom();
});

function persist() {
  saveSessions(sessions.value);
}

function openNewChat() {
  const session = createSession();
  sessions.value.unshift(session);
  currentId.value = session.session_id;
  tab.value = "chat";
  chatError.value = "";
  persist();
}

function openChat() {
  tab.value = "chat";
  openNewChat();
}

function openSession(sessionId) {
  currentId.value = sessionId;
  tab.value = "chat";
  pinToBottom();
}

function removeSession(sessionId) {
  sessions.value = sessions.value.filter((item) => item.session_id !== sessionId);
  if (!sessions.value.length) sessions.value = [createSession()];
  if (!sessions.value.some((item) => item.session_id === currentId.value)) {
    currentId.value = sessions.value[0].session_id;
  }
  persist();
}

async function send() {
  const text = draft.value.trim();
  const session = current.value;
  if (!text || !session) return;

  activeChat?.abort();
  const controller = new AbortController();
  activeChat = controller;

  draft.value = "";
  chatError.value = "";
  session.messages.push({ role: "user", content: text });
  if (session.title === "新对话") session.title = titleFrom(text);
  const history = session.messages.filter((message) => message.content);
  const reply = reactive({ role: "assistant", content: "" });
  session.messages.push(reply);
  persist();
  sending.value = true;
  pinToBottom();
  try {
    const full = await streamChat(history, "default", (textSoFar) => {
      if (controller.signal.aborted) return;
      reply.content = textSoFar;
    }, controller.signal);
    if (controller.signal.aborted) return;
    if (!full.trim()) reply.content = "抱歉，这次没有生成出回复，请再发一次。";
  } catch (error) {
    if (controller.signal.aborted || error?.name === "AbortError") return;
    chatError.value = error instanceof Error ? error.message : "发送失败";
  } finally {
    if (!reply.content) {
      const index = session.messages.indexOf(reply);
      if (index !== -1) session.messages.splice(index, 1);
    }
    if (activeChat === controller) {
      activeChat = null;
      sending.value = false;
    }
    persist();
  }
}

function formatMeta(metadata) {
  return JSON.stringify(metadata ?? {}, null, 2);
}

async function runSearch() {
  const text = query.value.trim();
  if (!text || searching.value) return;
  searching.value = true;
  searchError.value = "";
  try {
    hits.value = await searchKnowledge(text, Number(resultLimit.value) || 8);
  } catch (error) {
    hits.value = [];
    searchError.value = error instanceof Error ? error.message : "检索失败";
  } finally {
    searching.value = false;
  }
}

async function onUploadRequest({ file }) {
  uploading.value = true;
  uploadMessage.value = "";
  try {
    const result = await uploadKnowledge(file);
    uploadMessage.value = `已写入 ${result.filename}`;
  } catch (error) {
    uploadMessage.value = error instanceof Error ? error.message : "上传失败";
  } finally {
    uploading.value = false;
  }
}

onUnmounted(() => {
  stopChat();
  stopSpeech();
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  unbindPane(messagePane.value);
});

onMounted(async () => {
  try {
    const data = await fetchHealth();
    ready.value = Boolean(data.ready);
    healthError.value = data.ready ? "" : data.error || "客服还没有组装完成";
  } catch {
    ready.value = false;
    healthError.value = "连不上 http://127.0.0.1:8000，请先启动 FastAPI";
  }
});
</script>

<template>
  <el-container class="app">
    <el-aside width="280px" class="sidebar">
      <p class="sidebar-title">控制面板</p>
      <div class="new-chat" @click="openChat">
        <el-icon><ChatDotRound /></el-icon>
        <span>新建会话</span>
      </div>
      <!-- <el-button class="block" text :class="{ current: tab === 'upload' }" @click="tab = 'upload'">上传资料</el-button>
      <el-button class="block" text :class="{ current: tab === 'search' }" @click="tab = 'search'">知识库检索</el-button> -->
      <p class="sidebar-title">最近</p>
      <div v-for="item in sessions" :key="item.session_id" class="session-row">
        <div
          class="session"
          :class="{ current: tab === 'chat' && item.session_id === currentId }"
          @click="openSession(item.session_id)"
        >
          {{ item.title }}
        </div>
        <el-button text type="danger" aria-label="删除该会话" @click="removeSession(item.session_id)">
          <el-icon><Delete /></el-icon>
        </el-button>
      </div>
    </el-aside>

    <el-main>
      <div class="title">户外运动店铺智能客服</div>
      <el-divider />
      <el-alert v-if="ready === false" :title="healthError" type="error" show-icon :closable="false" />

      <section v-if="tab === 'chat'" class="thread">
        <div ref="messagePane" class="messages">
          <article
            v-for="(message, index) in current?.messages || []"
            v-show="message.content"
            :key="index"
            class="row"
            :class="message.role"
          >
            <el-avatar :src="circleUrl" :size="30" />
            <div v-if="message.role === 'assistant'" class="reply">
              <div
                class="bubble markdown"
                :class="{ streaming: sending && index === (current?.messages.length || 0) - 1 }"
                v-html="renderMarkdown(message.content)"
              />
              <div v-if="!(sending && index === (current?.messages.length || 0) - 1)" class="reply-actions">
                <el-button
                  class="copy"
                  text
                  :aria-label="copiedIndex === index ? '已复制' : '复制 Markdown'"
                  @click="copyMarkdown(message.content, index)"
                >
                  <el-icon><Check v-if="copiedIndex === index" /><CopyDocument v-else /></el-icon>
                </el-button>
                <el-button
                  class="copy"
                  text
                  :aria-label="speakingIndex === index || speechLoading === index ? '停止朗读' : '朗读'"
                  @click="toggleSpeech(message.content, index)"
                >
                  <el-icon><VideoPause v-if="speakingIndex === index || speechLoading === index" /><Headset v-else /></el-icon>
                </el-button>
              </div>
            </div>
            <div v-else class="bubble">{{ message.content }}</div>
          </article>
          <p v-if="sending && !current?.messages.at(-1)?.content" class="pending">客服思考中...</p>
        </div>
        <el-alert v-if="chatError" class="gap" :title="chatError" type="error" show-icon :closable="false" />
        <div class="composer-row">
          <el-input
            v-model="draft"
            class="composer"
            placeholder="请输入"
            @keyup.enter="send"
          />
          <el-button
            class="send"
            circle
            type="primary"
            :aria-label="sending ? '停止' : '发送'"
            :disabled="!sending && !draft.trim()"
            @click="sending ? stopChat() : send()"
          >
            <el-icon><VideoPause v-if="sending" /><Promotion v-else /></el-icon>
          </el-button>
        </div>
      </section>

      <section v-else-if="tab === 'upload'" class="panel">
        <h2>上传资料</h2>
        <p>接受 txt、pdf、csv。文件会写入后端的资料目录并同步到向量库。</p>
        <el-upload
          :show-file-list="false"
          accept=".txt,.pdf,.csv"
          :http-request="onUploadRequest"
          :disabled="uploading"
        >
          <el-button type="primary" :loading="uploading">选择文件</el-button>
        </el-upload>
        <p v-if="uploadMessage">{{ uploadMessage }}</p>
      </section>

      <section v-else class="panel">
        <h2>检索知识库</h2>
        <el-form class="search" inline @submit.prevent="runSearch">
          <el-form-item>
            <el-input v-model="query" placeholder="输入要检索的问题" clearable @keyup.enter="runSearch" />
          </el-form-item>
          <el-form-item label="条数">
            <el-input-number v-model="resultLimit" :min="1" :max="20" />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" :loading="searching" :disabled="!query.trim()" @click="runSearch">检索</el-button>
          </el-form-item>
        </el-form>
        <el-alert v-if="searchError" :title="searchError" type="error" show-icon :closable="false" />
        <el-card v-for="(hit, index) in hits" :key="index" class="hit" shadow="never">
          <p>{{ hit.content }}</p>
          <pre>{{ formatMeta(hit.metadata) }}</pre>
        </el-card>
        <el-empty v-if="!hits.length && !searching && !searchError" description="还没有检索结果" />
      </section>
    </el-main>
  </el-container>
</template>
