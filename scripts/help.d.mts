import type { HelpData } from "@wx/help/search.ts";
export function helpData(): Promise<{ data: HelpData; images: Record<string, Uint8Array> }>;
export function writeHelp(dist: string): Promise<void>;
