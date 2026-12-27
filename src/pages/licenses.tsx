import { t } from "@wx/common/text.ts";
import { TitleBar } from "../ui/nav.tsx";

const ALL = [
  { name: "言件（本应用源代码）", license: "GPL-3.0-or-later", url: "github.com/3dudu/yanjian_oss" },
  { name: "Sculta", license: "GPL-3.0-or-later", url: "github.com/wrong-nebula/sculta" },
  { name: "Noto Sans SC", license: "SIL OFL 1.1", url: "github.com/notofonts/noto-cjk" },
  { name: "three.js 0.170.0", license: "MIT", url: "github.com/mrdoob/three.js" },
  { name: "Preact", license: "MIT", url: "github.com/preactjs/preact" },
];

export function Licenses() {
  return (
    <>
      <TitleBar title={t("me.licenses")} />
      <div class="scroll"><div class="page">
        <div class="group top">
          {ALL.map((a) => <div class="item" key={a.name}><div class="item-main">{a.name}<div class="item-note selectable">{a.url}</div></div><div class="item-value">{a.license}</div></div>)}
        </div>
      </div></div>
    </>
  );
}
