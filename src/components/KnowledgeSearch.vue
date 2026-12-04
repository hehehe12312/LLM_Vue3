<script setup>
import { ref } from "vue";
import { searchKnowledge } from "../api";

const query = ref("");
const resultLimit = ref(8);
const hits = ref([]);
const searching = ref(false);
const searchError = ref("");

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
</script>

<template>
  <section class="panel">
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
</template>
