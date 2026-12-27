import type { EngineClient } from "../../../../web3d/src/engine/client.ts";
import type { ChatSession } from "../project/chat.ts";
import type { OpSession } from "../project/ops.ts";
import type { Session } from "../project/session.ts";
import type { ProjectStore } from "../project/store.ts";
import type { WorkerHost } from "../runtime/host.ts";
import type { Exporter } from "./exporter.ts";
import type { Stage } from "./stage.ts";

/** 一次打开所用的全部东西。放在页面外，setData 不会去碰 */
export interface Work {
  store: ProjectStore; host: WorkerHost; engine: EngineClient; chat: ChatSession; stage: Stage; session: Session; ops: OpSession; exporter: Exporter;
  /** 正在画静态图，以及画的期间模型又变了 */ drawing: boolean; redraw: boolean;
  id: string; name: string; thumbTimer?: ReturnType<typeof setTimeout>;
  /** 代码页签的草稿，和上次从模型同步来的代码；两者不同表示有没运行的修改 */
  draft: string; synced: string;
}
export const at: { work: Partial<Work>; closed: boolean } = { work: {}, closed: false };
/** 页面的一组方法；this 是页面实例 */
export type Methods = Record<string, (this: any, ...args: any[]) => any>;
