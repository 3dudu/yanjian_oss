import type { EngineClient, EvalInput, EvalOutput } from "../engine/client.ts";
import { EngineError } from "../engine/client.ts";
import { withFont, type FontFiles } from "../engine/font.ts";
import type { Checker } from "./chat.ts";
import { badLines, furthest, offBed, serious, setRange } from "./sliders.ts";
import type { CheckResult } from "./types.ts";

/** 滑杆试算的总时限：手机较慢，超出后不再逐一试算 */
const PROBE_BUDGET_MS = 15_000;
const HINT: Partial<Record<string, string>> = { TIMEOUT: "the script took too long to compute; simplify it", TRAP: "the engine stopped unexpectedly; simplify the script" };

/** 在手机上试算。engine 须是单独的一个，不能与显示中的模型共用 */
export class ClientChecker implements Checker {
  readonly assets = true;
  constructor(private readonly engine: EngineClient, /** 省略时由引擎一侧自己加字库 */ private readonly font: (() => Promise<FontFiles>) | null, private readonly files: Record<string, Uint8Array>, private readonly budgetMs = PROBE_BUDGET_MS) {}

  private async input(script: string, holeComp: number): Promise<EvalInput> {
    const input = { script, params: {}, holeComp, assets: this.files };
    return this.font ? withFont(input, this.font) : input;
  }

  async check(script: string, holeComp: number): Promise<CheckResult> {
    let input: EvalInput, out: EvalOutput, result: Extract<CheckResult, { ok: true }>;
    try {
      input = await this.input(script, holeComp);
      out = await this.engine.evaluate(input);
      const report = await this.engine.report();
      result = { ok: true, metrics: out.metrics, parts: report.parts, params: out.params, holes: out.holes, findings: serious(report), floating: offBed(out.boxes), sliders: badLines(script, out.params) };
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "SCRIPT";
      return { ok: false, code, message: HINT[code] ?? (e as Error).message };
    }
    if (result.findings.length) return result;
    const until = Date.now() + this.budgetMs;
    for (const p of out.params) for (const v of [p.min, p.max]) {
      if (v === p.value || !(p.min < p.max)) continue;
      if (Date.now() >= until) return result;
      const { problem, dead } = await this.probe(input, p.name, v);
      if (problem) result.sliders.push(`${p.name} = ${v}: ${problem}`);
      if (dead) return result;
    }
    return result;
  }

  async narrow(script: string, holeComp: number): Promise<string> {
    let input: EvalInput, out: EvalOutput;
    try {
      input = await this.input(script, holeComp);
      out = await this.engine.trial(input);
    } catch { return script; }
    const until = Date.now() + this.budgetMs;
    for (const p of out.params) {
      const end = async (v: number) => {
        if (v === p.value || Date.now() >= until) return v;
        const first = await this.probe(input, p.name, v);
        if (!first.problem) return v;
        if (first.dead) return p.value; // 这一端会卡死，不再二分，改为固定在当前值
        // 时间用完或卡死后一律按“不可用”处理，二分就停在最后一个确认可用的值
        let dead = false;
        return furthestAsync(p, v, async (x) => { if (dead || Date.now() >= until) return false; const r = await this.probe(input, p.name, x); dead = !!r.dead; return !r.problem; });
      };
      const min = await end(p.min), max = await end(p.max);
      if (min !== p.min || max !== p.max) script = setRange(script, p.name, min, max);
    }
    return script;
  }

  /** 只改一个参数时的问题；dead 表示卡死或崩溃，引擎已重建 */
  private async probe(input: EvalInput, name: string, value: number): Promise<{ problem: string; dead?: boolean }> {
    try {
      await this.engine.evaluate({ ...input, params: { [name]: value } });
      return { problem: serious(await this.engine.report()).map((f) => `${f.part}: ${f.message}`).join("; ") };
    } catch (e) {
      const code = (e as EngineError).code;
      return { problem: HINT[code] ?? ((e as Error).message || "failed"), dead: code === "TIMEOUT" || code === "TRAP" };
    }
  }
}

/** 二分的每一步都要等引擎，所以先记下每个值的结果，再用同一个 furthest 计算 */
async function furthestAsync(p: Parameters<typeof furthest>[0], bad: number, works: (v: number) => Promise<boolean>): Promise<number> {
  const known = new Map<number, boolean>();
  for (;;) {
    let ask: number | undefined;
    const r = furthest(p, bad, (v) => { if (known.has(v)) return known.get(v)!; ask ??= v; return false; });
    if (ask === undefined) return r;
    known.set(ask, await works(ask));
  }
}
