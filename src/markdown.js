import DOMPurify from "dompurify";
import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: true });

const numberPattern = /(?:¥|￥|\$)?\d+(?:\.\d+)?(?:%|％|℃|°C|cm|mm|kg|g|ml|元|码)?/gi;

function highlightNumbers(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);
  for (const node of textNodes) {
    if (node.parentElement?.closest("code, pre")) continue;
    const text = node.nodeValue || "";
    numberPattern.lastIndex = 0;
    if (!numberPattern.test(text)) continue;
    numberPattern.lastIndex = 0;
    const fragment = document.createDocumentFragment();
    let last = 0;
    for (const match of text.matchAll(numberPattern)) {
      const index = match.index ?? 0;
      if (index > last) fragment.append(text.slice(last, index));
      const mark = document.createElement("span");
      mark.className = "key-number";
      mark.textContent = match[0];
      fragment.append(mark);
      last = index + match[0].length;
    }
    if (last < text.length) fragment.append(text.slice(last));
    node.parentNode?.replaceChild(fragment, node);
  }
  return template.innerHTML;
}

export function plainText(text) {
  return String(text ?? "")
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```\w*\n?|```/g, ""))
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}[-*+]\s+/gm, "")
    .replace(/^\s{0,3}\d+\.\s+/gm, "")
    .replace(/[*_~]+/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function renderMarkdown(text) {
  const raw = marked.parse(String(text ?? ""), { async: false });
  const clean = DOMPurify.sanitize(raw, {
    FORBID_TAGS: ["img", "script", "iframe", "object", "embed", "form", "style", "link"],
  });
  return highlightNumbers(clean);
}
