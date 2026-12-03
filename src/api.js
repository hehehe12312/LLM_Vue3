const base = (import.meta.env.VITE_API_BASE ?? "http://127.0.0.1:8000").replace(/\/$/, "");

async function readError(response) {
  const text = await response.text();
  try {
    const data = JSON.parse(text);
    if (typeof data.detail === "string" && data.detail) return data.detail;
  } catch {
    // 响应不是 JSON 时，直接用原文。
  }
  return text || `请求失败 ${response.status}`;
}

export async function fetchHealth() {
  const response = await fetch(`${base}/health`);
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function streamChat(messages, userId, onText, signal) {
  const response = await fetch(`${base}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId, messages }),
    signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  if (!response.body) throw new Error("服务没有返回流式内容");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  const cancelReader = () => {
    reader.cancel().catch(() => {});
  };
  signal?.addEventListener("abort", cancelReader);

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";
      for (const frame of frames) {
        const dataLine = frame.split("\n").find((line) => line.startsWith("data:"));
        if (!dataLine) continue;
        const eventLine = frame.split("\n").find((line) => line.startsWith("event:"));
        const event = eventLine ? eventLine.slice(6).trim() : "";
        let payload;
        try {
          payload = JSON.parse(dataLine.slice(5).trim());
        } catch {
          continue;
        }
        if (signal?.aborted) return full;
        if (event === "token" && payload.text) {
          full += payload.text;
          onText(full);
        }
      }
    }
  } finally {
    signal?.removeEventListener("abort", cancelReader);
  }
  return full;
}

export async function searchKnowledge(query, k) {
  const response = await fetch(`${base}/knowledge/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, k }),
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function streamSpeech(text, signal, onChunk) {
  const response = await fetch(`${base}/speech`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    signal,
  });
  if (!response.ok) throw new Error(await readError(response));
  if (!response.body) throw new Error("服务没有返回音频");

  const reader = response.body.getReader();
  const cancelReader = () => {
    reader.cancel().catch(() => {});
  };
  signal?.addEventListener("abort", cancelReader);
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value?.byteLength) onChunk(value.slice(0));
    }
  } finally {
    signal?.removeEventListener("abort", cancelReader);
  }
}

export async function uploadKnowledge(file) {
  const body = new FormData();
  body.append("file", file);
  const response = await fetch(`${base}/knowledge/files`, { method: "POST", body });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}
