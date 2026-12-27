import type { ChatMessage, ChatSession } from "../project/chat.ts";
import { num, t } from "../common/text.ts";

const whd = (s: number[]) => s.map(num).join(" × ");
function sizeLine({ before, after }: ChatMessage): string {
  if (!after) return "";
  return before?.length && whd(before) !== whd(after) ? t("chat.size_change", { before: whd(before), after: whd(after) }) : `${whd(after)} mm`;
}

/** 对话面板显示的内容 */
export function chatView(c: ChatSession) {
  const now = c.session?.rev?.id;
  return {
    messages: c.messages.map((m) => ({
      id: m.id, mine: m.role === "user", muted: !!m.errorKey, text: m.errorKey ? t(m.errorKey) : m.text, size: sizeLine(m), stale: !!m.script,
      step: m.revId ? `${t("projects.version", { n: m.seq ?? 0 })}${m.revId === now ? ` · ${t("chat.current")}` : ""}` : "",
    })),
    noMessages: !c.messages.length, idle: c.idle, applying: c.status === "applying",
    chatStatus: c.status ? t(`chat.status_${c.status}`) : "", chatError: c.status ? "" : c.offline && t(c.offline),
  };
}
