import { useEffect, useState } from "preact/hooks";
import { t } from "@wx/common/text.ts";
import { search, type HelpBlock, type HelpData } from "@wx/help/search.ts";
import { loadScript } from "../engine/load.ts";
import { nav, TitleBar } from "../ui/nav.tsx";

let loading: Promise<HelpData> | undefined;
/** 内容较大，第一次打开帮助时才载入 */
const load = () => (loading ??= loadScript("help.js").then(() => (window as any).MM_HELP as HelpData).catch((e) => { loading = undefined; throw e; }));
const go = (id: string) => nav.push({ name: "help", id });
/** 正文是构建时从仓库内的帮助源文件生成的，没有用户输入 */
const html = (h?: string) => ({ __html: h ?? "" });
const row = (id: string, title: string, note = "") => (
  <button class="item" key={id} onClick={() => go(id)}><span class="item-main">{title}{note && <span class="item-note">{note}</span>}</span><span class="arrow" /></button>
);

function Index({ data }: { data: HelpData }) {
  const [query, setQuery] = useState("");
  const q = query.trim(), found = search(data, q);
  const groups: { name: string; ops: string[] }[] = [];
  for (const op of data.ops) {
    const { section } = data.pages[`op-${op}`], last = groups[groups.length - 1];
    if (last?.name === section) last.ops.push(op); else groups.push({ name: section, ops: [op] });
  }
  return (
    <>
      <input class="search" maxLength={40} placeholder={t("help.search")} aria-label={t("help.search")} value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      {q ? (found.length ? <div class="group">{found.map((f) => row(f.id, f.title, f.note))}</div> : <div class="nothing">{t("help.none")}</div>) : (
        (["start", "language", "reference"] as const).map((k) => (
          <div key={k}>
            <div class="label">{data.pages[data.nav[k][0]].section}</div>
            <div class="group">{data.nav[k].map((id) => row(id, data.pages[id].title))}</div>
            {k === "start" && groups.map((g) => (
              <div key={g.name}>
                <div class="label">{g.name}</div>
                <div class="group tiles">
                  {g.ops.map((op) => <button class="tile" key={op} onClick={() => go(`op-${op}`)}><img class="tile-icon" alt="" src={`help/${op}.png`} /><span class="tile-name">{data.pages[`op-${op}`].title}</span></button>)}
                </div>
              </div>
            ))}
          </div>
        ))
      )}
    </>
  );
}

function Block({ b }: { b: HelpBlock }) {
  const [open, setOpen] = useState(false);
  if (b.t === "img") return <img class="hero" alt="" src={`help/${b.img}.png`} />;
  if (b.t === "text") return (
    <>
      <div dangerouslySetInnerHTML={html(b.h)} />
      {!!b.links?.length && <div class="links">{b.links.map((l) => <button class="link" key={l.id} onClick={() => go(l.id)}>{l.title}</button>)}</div>}
    </>
  );
  if (b.t === "code") return <div class="listing card"><code dangerouslySetInnerHTML={html(b.h)} /></div>;
  if (b.t === "fold") return (
    <div class="group gap">
      <button class="item" aria-expanded={open} onClick={() => setOpen(!open)}><span class="item-main">{b.title}</span><span class={`arrow ${open ? "down" : ""}`} /></button>
      {open && <div class="listing wrap"><code dangerouslySetInnerHTML={html(b.h)} /></div>}
    </div>
  );
  return (
    <div class="figure">
      {b.img && <img class="sample-shot" alt="" src={`help/${b.img}.png`} />}
      <div class="caption"><span class="item-main">{b.name}</span><button class="btn main small" onClick={() => nav.push({ name: "work", tryCode: { name: b.name!, code: b.code! } })}>{t("help.try")}</button></div>
      <div class="listing"><code dangerouslySetInnerHTML={html(b.h)} /></div>
    </div>
  );
}

export function Help({ id }: { id?: string }) {
  const [data, setData] = useState<HelpData | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => { load().then(setData, (e) => { console.error(e); setFailed(true); }); }, []);
  const p = id ? data?.pages[id] : undefined;
  return (
    <>
      <TitleBar title={t("help.title")} />
      <div class="scroll"><div class="page help">
        {failed || (data && id && !p) ? <div class="nothing">{t("help.missing")}</div>
          : !data ? <div class="waiting"><div class="spin" /></div>
          : p ? <><h1 class="h1">{p.title}</h1>{p.blocks.map((b, i) => <Block key={i} b={b} />)}</>
          : <Index data={data} />}
      </div></div>
    </>
  );
}
