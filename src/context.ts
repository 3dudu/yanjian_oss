import { createContext } from "preact";
import { useContext } from "preact/hooks";
import { Settings, type SettingsData } from "@wx/project/settings.ts";
import { ProjectStore } from "@wx/project/store.ts";
import { createSpawn } from "./engine/load.ts";
import { WorkerHost } from "./engine/host.ts";
import { openFiles, xhsDisk, type PersistentFiles } from "./platform/files.ts";
import { userDataPath } from "./platform/xhs.ts";

export interface App { root: string; store: ProjectStore; files: PersistentFiles; settings: Settings; host: WorkerHost }

export async function createApp(): Promise<App> {
  const base = await userDataPath(), disk = base ? await xhsDisk() : null, root = base ?? "/memory";
  const files = await openFiles(disk, root), store = new ProjectStore(`${root}/projects`, files), path = `${root}/settings.json`;
  try { store.purgeTrash(); } catch (e) { console.warn(e); }
  const settings = new Settings({ get: () => (files.exists(path) ? JSON.parse(files.readText(path)) : undefined), set: (v: SettingsData) => files.write(path, JSON.stringify(v)) });
  const host = new WorkerHost(await createSpawn());
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt) { host.suspended(Date.now() - hiddenAt); hiddenAt = 0; }
  });
  return { root, store, files, settings, host };
}

export const AppContext = createContext<App>(null!);
export const useApp = (): App => useContext(AppContext);
