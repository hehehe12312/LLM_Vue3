<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from "vue";
import { fetchHealth, streamChat } from "./api";
import { createSession, loadSessions, saveSessions, titleFrom } from "./sessions";
import AppSidebar from "./components/AppSidebar.vue";
import ChatThread from "./components/ChatThread.vue";
import KnowledgeSearch from "./components/KnowledgeSearch.vue";
import KnowledgeUpload from "./components/KnowledgeUpload.vue";

const tab = ref("chat");
const ready = ref(null);
const healthError = ref("");
const sessions = ref(loadSessions());
const currentId = ref(sessions.value[0].session_id);
const sending = ref(false);
const chatError = ref("");
const threadRef = ref(null);
let activeChat = null;

const current = computed(() => sessions.value.find((item) => item.session_id === currentId.value));

function stopChat() {
  activeChat?.abort();
}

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

async function openSession(sessionId) {
  currentId.value = sessionId;
  tab.value = "chat";
  await nextTick();
  threadRef.value?.pinToBottom();
}

function removeSession(sessionId) {
  sessions.value = sessions.value.filter((item) => item.session_id !== sessionId);
  if (!sessions.value.length) sessions.value = [createSession()];
  if (!sessions.value.some((item) => item.session_id === currentId.value)) {
    currentId.value = sessions.value[0].session_id;
  }
  persist();
}

async function send(text) {
  const session = current.value;
  if (!text || !session) return;

  activeChat?.abort();
  const controller = new AbortController();
  activeChat = controller;

  chatError.value = "";
  session.messages.push({ role: "user", content: text });
  if (session.title === "新对话") session.title = titleFrom(text);
  const history = session.messages.filter((message) => message.content);
  const reply = reactive({ role: "assistant", content: "" });
  session.messages.push(reply);
  persist();
  sending.value = true;
  threadRef.value?.pinToBottom();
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

onUnmounted(stopChat);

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
    <AppSidebar
      :sessions="sessions"
      :current-id="currentId"
      :tab="tab"
      @new-chat="openNewChat"
      @open-session="openSession"
      @remove-session="removeSession"
    />

    <el-main>
      <div class="title">户外运动店铺智能客服</div>
      <el-divider />
      <el-alert v-if="ready === false" :title="healthError" type="error" show-icon :closable="false" />

      <ChatThread
        v-if="tab === 'chat'"
        ref="threadRef"
        :session-id="currentId"
        :messages="current?.messages || []"
        :sending="sending"
        :error="chatError"
        @send="send"
        @stop="stopChat"
        @update:error="chatError = $event"
      />
      <KnowledgeUpload v-else-if="tab === 'upload'" />
      <KnowledgeSearch v-else />
    </el-main>
  </el-container>
</template>
