import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "@wx/common/text.ts";
import { chatView } from "@wx/work/chat-view.ts";
import type { Workspace } from "./controller.ts";

const ASKS = ["chat.ask_holes", "chat.ask_round", "chat.ask_thick"];

export function Chat({ work, onFocus }: { work: Workspace; onFocus: () => void }) {
  const [text, setText] = useState("");
  const talk = useRef<HTMLDivElement>(null);
  const chat = work.chat;
  const v = chat ? chatView(chat) : null;
  useEffect(() => { const el = talk.current; if (el) el.scrollTop = el.scrollHeight; }, [v?.messages.length, v?.idle, v?.chatStatus]);
  if (!chat || !v) return <div class="body" />;
  const send = async (value: string) => { if (await work.say(value)) setText(""); };
  return (
    <div class="body chat">
      <div class="talk" ref={talk}>
        <div class="talk-inner">
          {v.noMessages && <div class="dim">{t(work.session ? "chat.empty" : "chat.new_empty")}</div>}
          {v.messages.map((m) => (
            <div key={m.id} class={`message ${m.mine ? "mine" : ""}`}>
              <div class={`bubble ${m.muted ? "dim" : ""}`}>
                <span class="said">{m.text}</span>
                {m.size && <div class="note">{m.size}</div>}
                {m.step && <div class="note">{m.step}</div>}
                {m.stale && (
                  <>
                    <div class="note">{t("chat.stale")}</div>
                    <button class="btn main small apply" disabled={!v.idle} onClick={() => void work.applyLater(m.id)}>{t("chat.apply")}</button>
                  </>
                )}
              </div>
            </div>
          ))}
          {!v.idle && (
            <div class="progress">
              <span class={v.chatError ? "bad" : "dim"}>{v.chatError || v.chatStatus}</span>
              {v.chatError && <button class="btn main small" onClick={() => void work.retryChat()}>{t("chat.retry")}</button>}
              <button class="btn second small" disabled={v.applying} onClick={() => chat.cancel()}>{t("common.cancel")}</button>
            </div>
          )}
          <div class="end" />
        </div>
      </div>
      {v.noMessages && work.session && <div class="asks"><div class="ask-row">{ASKS.map((k) => <button key={k} class="chip on" onClick={() => void send(t(k))}>{t(k)}</button>)}</div></div>}
      <div class="compose">
        <textarea class="input" rows={1} maxLength={1000} placeholder={t(work.session ? "chat.input" : "chat.input_new")} aria-label={t(work.session ? "chat.input" : "chat.input_new")} value={text} onFocus={onFocus} onInput={(e) => setText(e.currentTarget.value)} />
        <button class="btn main small" disabled={!v.idle || !text.trim()} onClick={() => void send(text)}>{t("chat.send")}</button>
      </div>
      <div class="ai-note">{t("chat.notice")}</div>
    </div>
  );
}
