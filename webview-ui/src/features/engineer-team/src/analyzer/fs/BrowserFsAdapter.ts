// Browser adapter: File System Access API with a webkitdirectory fallback so the
// Bolt preview can analyze a real folder picked by the user. Read-only.
import type { DirEntry, FileStat, FsAdapter } from "./FsAdapter";
import { normalizePath } from "../core/PathGuard";

interface PickerEntry {
  kind: "file" | "directory";
  name: string;
  values(): AsyncIterableIterator<PickerFile | PickerDirHandle>;
}

interface PickerFile {
  kind: "file";
  name: string;
  getFile(): Promise<File>;
}

interface PickerDirHandle {
  kind: "directory";
  name: string;
  values(): AsyncIterableIterator<PickerFile | PickerDirHandle>;
}

export class BrowserFsAdapter implements FsAdapter {
  readonly id = "browser";
  private files = new Map<string, File>();
  private dirs = new Set<string>();
  private rootName: string;

  private constructor(rootName: string) {
    this.rootName = rootName;
  }

  static async fromDirectoryPicker(): Promise<BrowserFsAdapter> {
    const anyWindow = window as unknown as {
      showDirectoryPicker?: () => Promise<PickerDirHandle>;
    };
    if (anyWindow.showDirectoryPicker) {
      const handle: PickerDirHandle = await anyWindow.showDirectoryPicker();
      const adapter = new BrowserFsAdapter(handle.name);
      await adapter.walkHandle(handle, "");
      return adapter;
    }
    throw new Error("File System Access API not available; use fromInputFileList.");
  }

  static fromInputFileList(fileList: FileList): BrowserFsAdapter {
    const firstRel = (fileList[0] as (File & { webkitRelativePath?: string }) | undefined)?.webkitRelativePath ?? "";
    const inferredRoot = firstRel.split("/")[0]?.trim() || "picked-folder";
    const adapter = new BrowserFsAdapter(inferredRoot);
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const parts = rel.split("/");
      parts.shift(); // drop the picked root folder name
      const repoRel = normalizePath(parts.join("/"));
      if (repoRel) adapter.files.set(repoRel, file);
      for (let d = 0; d < parts.length - 1; d++) {
        adapter.dirs.add(normalizePath(parts.slice(0, d + 1).join("/")));
      }
    }
    return adapter;
  }

  private async walkHandle(handle: PickerEntry, prefix: string): Promise<void> {
    for await (const entry of handle.values()) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.kind === "directory") {
        this.dirs.add(path);
        await this.walkHandle(entry as PickerDirHandle, path);
      } else {
        this.files.set(path, entry as unknown as File);
      }
    }
  }

  async listDir(path: string): Promise<DirEntry[]> {
    const norm = path ? normalizePath(path) : "";
    const prefix = norm ? norm + "/" : "";
    const seen = new Map<string, DirEntry>();
    for (const filePath of this.files.keys()) {
      if (!filePath.startsWith(prefix)) continue;
      const rest = filePath.slice(prefix.length);
      const name = rest.split("/")[0];
      if (name && !seen.has(name)) {
        seen.set(name, {
          name,
          path: prefix + name,
          isFile: !rest.includes("/"),
          isDirectory: rest.includes("/"),
          isSymbolicLink: false,
        });
      }
    }
    for (const dirPath of this.dirs) {
      if (!dirPath.startsWith(prefix) || dirPath === norm) continue;
      const rest = dirPath.slice(prefix.length);
      const name = rest.split("/")[0];
      if (name && !seen.has(name)) {
        seen.set(name, {
          name,
          path: prefix + name,
          isFile: false,
          isDirectory: true,
          isSymbolicLink: false,
        });
      }
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  async readText(path: string, maxBytes: number): Promise<string> {
    const file = this.files.get(normalizePath(path));
    if (!file) throw new Error(`ENOENT: ${path}`);
    const sliced = file.slice(0, maxBytes);
    return sliced.text();
  }

  async stat(path: string): Promise<FileStat> {
    const norm = normalizePath(path);
    const file = this.files.get(norm);
    if (file) return { size: file.size, isFile: true, isDirectory: false, isSymbolicLink: false };
    if (this.dirs.has(norm)) return { size: 0, isFile: false, isDirectory: true, isSymbolicLink: false };
    throw new Error(`ENOENT: ${path}`);
  }

  get rootLabel(): string {
    return this.rootName;
  }
}
