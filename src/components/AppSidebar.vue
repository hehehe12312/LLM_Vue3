<script setup>
import { ChatDotRound, Delete } from "@element-plus/icons-vue";

defineProps({
  sessions: { type: Array, required: true },
  currentId: { type: String, required: true },
  tab: { type: String, required: true },
});

const emit = defineEmits(["new-chat", "open-session", "remove-session"]);
</script>

<template>
  <el-aside width="280px" class="sidebar">
    <p class="sidebar-title">控制面板</p>
    <div class="new-chat" @click="emit('new-chat')">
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
        @click="emit('open-session', item.session_id)"
      >
        {{ item.title }}
      </div>
      <el-button text type="danger" aria-label="删除该会话" @click="emit('remove-session', item.session_id)">
        <el-icon><Delete /></el-icon>
      </el-button>
    </div>
  </el-aside>
</template>
