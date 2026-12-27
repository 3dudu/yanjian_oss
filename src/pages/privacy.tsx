import { t } from "@wx/common/text.ts";
import { TitleBar } from "../ui/nav.tsx";

export function Privacy() {
  return (
    <>
      <TitleBar title={t("me.privacy_policy")} />
      <div class="scroll"><div class="page prose">
        {(["local", "ai", "album", "account"] as const).map((k) => (
          <section key={k}><h2 class="h-h2">{t(`datause.${k}_title`)}</h2><p class="h-p">{t(`datause.${k}_text`)}</p></section>
        ))}
      </div></div>
    </>
  );
}
