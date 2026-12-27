import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
/** millimake 源码，只读引用 */
export const source = process.env.MILLIMAKE ?? `${root}/millimake`;
