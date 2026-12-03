const STORAGE_KEY = "outdoor-cs-sessions";

export const GREETING =
  "你好，欢迎光临本店，我是户外运动店铺客服。发我城市和身高体重，我可以按天气推荐一款服饰并给尺码建议；也可以直接问选购场景、穿着搭配、发货时效、商品参数、洗护保养或售后退换。";

export function createSession() {
  return {
    session_id: crypto.randomUUID(),
    title: "新对话",
    messages: [{ role: "assistant", content: GREETING }],
  };
}

export function titleFrom(text) {
  const compact = text.trim().replace(/\s+/g, " ");
  return compact.length > 20 ? `${compact.slice(0, 20)}…` : compact || "新对话";
}

export function loadSessions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // 本地记录损坏时重新开始。
  }
  return [createSession()];
}

export function saveSessions(sessions) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
}
