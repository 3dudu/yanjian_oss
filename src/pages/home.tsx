import { useEffect, useState } from "preact/hooks";
import samples from "@protocol-data/samples.json";
import { startChat } from "@wx/project/chat.ts";
import { sizeText, t, whenText } from "@wx/common/text.ts";
import { useApp } from "../context.ts";
import { askConsent } from "../ui/consent.ts";
import { dataUrl } from "../ui/data-url.ts";
import { ask, choose, toast } from "../ui/dialog.tsx";
import { nav, TitleBar } from "../ui/nav.tsx";

export function Home({ active }: { active: boolean }) {
  const app = useApp(), { files, store } = app;
  const [query, setQuery] = useState(""), [text, setText] = useState(""), [space, setSpace] = useState(""), [, setTurn] = useState(0);
  const refresh = () => setTurn((n) => n + 1);
  /** 存储写失败时提示，列表总是以存储为准 */
  const change = (f: () => void) => {
    try { f(); } catch (e) { console.error(e); toast(t("error.save")); }
    refresh();
  };
  useEffect(() => {
    if (active) void files.usage().then((u) => setSpace(u && u.used > u.limit * 0.8 ? t("projects.space_low", { used: Math.round(u.used / 1048576) }) : ""));
  }, [active]);

  const all = store.list(), q = query.trim().toLowerCase();
  const nameOf = (name: string) => name || t("projects.untitled");
  const shown = q ? all.filter((p) => nameOf(p.meta.name).toLowerCase().includes(q)) : all;
  const unfinished = store.loadChat("")?.messages.find((m) => m.role === "user")?.text ?? "";

  const generate = async () => {
    if (!text.trim() || !(await askConsent(app))) return;
    try { store.saveChat("", startChat(text.trim())); } catch (e) { console.error(e); return toast(t("error.save")); }
    setText("");
    nav.push({ name: "work", chat: true });
  };
  const more = async (id: string, name: string) => {
    const pick = await choose([t("common.rename"), t("projects.copy"), t("common.delete")]);
    if (pick === 0) {
      const next = await ask(t("projects.name"), "", name);
      if (next && next !== name) change(() => store.rename(id, next));
    } else if (pick === 1) change(() => { store.duplicate(id, t("projects.copy_name", { name }), Date.now()); });
    else if (pick === 2) change(() => { store.trash(id); toast(t("projects.deleted")); });
  };

  return (
    <>
      <TitleBar title={t("app.name")} back={false} />
      <div class="scroll"><div class="page">
        {!files.persistent && <div class="space">{t("notice.memory_only")}</div>}
        <div class="ask">
          {unfinished ? (
            <>
              <div class="dim">{t("projects.new_pending")}</div>
              <div class="wish">{unfinished}</div>
              <div class="buttons row-gap">
                <button class="btn second" onClick={() => change(() => store.clearNewChat())}>{t("projects.new_discard")}</button>
                <button class="btn main" onClick={() => nav.push({ name: "work", chat: true })}>{t("projects.new_continue")}</button>
              </div>
            </>
          ) : (
            <>
              <textarea class="ask-input" maxLength={1000} placeholder={t("projects.new_placeholder")} aria-label={t("projects.new_title")} value={text} onInput={(e) => setText(e.currentTarget.value)} />
              <button class="btn main block" disabled={!text.trim()} onClick={() => void generate()}>{t("projects.generate")}</button>
              <div class="dim note">{t("chat.notice")}</div>
            </>
          )}
        </div>
        {space && <div class="space">{space}</div>}
        {all.length > 0 ? (
          <>
            <div class="section">{t("projects.title")}</div>
            <input class="search" maxLength={40} placeholder={t("projects.search")} aria-label={t("projects.search")} value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
            {shown.length === 0 ? <div class="empty">{t("projects.no_match", { query: query.trim() })}</div> : (
              <div class="list">
                {shown.map(({ meta, rev, thumb }) => (
                  <div class="row" key={meta.id}>
                    <button class="open" onClick={() => nav.push({ name: "work", id: meta.id })}>
                      {thumb ? <img class="thumb" alt="" src={dataUrl(files.readBytes(thumb))} /> : <span class="thumb" />}
                      <span class="info">
                        <span class="name">{nameOf(meta.name)}</span>
                        <span class="dim">{sizeText(rev.metrics)}</span>
                        <span class="dim">{whenText(meta.updatedAt)}</span>
                      </span>
                    </button>
                    <button class="more" aria-label={t("common.more")} onClick={() => void more(meta.id, nameOf(meta.name))}><i /><i /><i /></button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : <div class="empty">{t("projects.empty_samples")}</div>}
        <div class="section">{t("projects.from_sample")}</div>
        <div class="samples">
          {Object.keys(samples).map((id) => (
            <button class="sample" key={id} onClick={() => nav.push({ name: "work", sample: id })}>
              <img class="shot" alt="" src={`samples/${id}.png`} />
              <span class="sample-name">{t(`sample.${id}`)}</span>
            </button>
          ))}
        </div>
      </div></div>
    </>
  );
}
