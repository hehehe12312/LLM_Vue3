<script setup>
import { reactive, toRefs } from "vue";
import { Check, CopyDocument, Headset, VideoPause } from "@element-plus/icons-vue";
import { renderMarkdown } from "../markdown";

defineProps({
  message: { type: Object, required: true },
  streaming: { type: Boolean, default: false },
  copied: { type: Boolean, default: false },
  speaking: { type: Boolean, default: false },
});

const emit = defineEmits(["copy", "speak"]);

const state = reactive({
  circleUrl: "https://cube.elemecdn.com/3/7c/3ea6beec64369c2642b92c6726f1epng.png",
  squareUrl: "https://cube.elemecdn.com/9/c2/f0ee8a3c7c9638a54940382568c9dpng.png",
  sizeList: ["small", "", "large"],
});
const { circleUrl } = toRefs(state);
</script>

<template>
  <article v-show="message.content" class="row" :class="message.role">
    <el-avatar :src="circleUrl" :size="30" />
    <div v-if="message.role === 'assistant'" class="reply">
      <div class="bubble markdown" :class="{ streaming }" v-html="renderMarkdown(message.content)" />
      <div v-if="!streaming" class="reply-actions">
        <el-button class="copy" text :aria-label="copied ? '已复制' : '复制 Markdown'" @click="emit('copy')">
          <el-icon><Check v-if="copied" /><CopyDocument v-else /></el-icon>
        </el-button>
        <el-button class="copy" text :aria-label="speaking ? '停止朗读' : '朗读'" @click="emit('speak')">
          <el-icon><VideoPause v-if="speaking" /><Headset v-else /></el-icon>
        </el-button>
      </div>
    </div>
    <div v-else class="bubble">{{ message.content }}</div>
  </article>
</template>
