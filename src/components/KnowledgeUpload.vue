<script setup>
import { ref } from "vue";
import { uploadKnowledge } from "../api";

const uploading = ref(false);
const uploadMessage = ref("");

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
</script>

<template>
  <section class="panel">
    <h2>上传资料</h2>
    <p>接受 txt、pdf、csv。文件会写入后端的资料目录并同步到向量库。</p>
    <el-upload :show-file-list="false" accept=".txt,.pdf,.csv" :http-request="onUploadRequest" :disabled="uploading">
      <el-button type="primary" :loading="uploading">选择文件</el-button>
    </el-upload>
    <p v-if="uploadMessage">{{ uploadMessage }}</p>
  </section>
</template>
