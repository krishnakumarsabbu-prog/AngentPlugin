// Writable filesystem abstraction for pack install, diff, backup, uninstall, and sync.
// Supports in-memory (tests), browser File System Access API (readwrite), and Node.js.

import { normalizePath, PathGuardError } from "../analyzer/core/PathGuard";

export interface WritableFsAdapter {
  readonly id: string;
  readonly rootLabel: string;
  exists(relPath: string): Promise<boolean>;
  readText(relPath: string): Promise<string | null>;
  writeText(relPath: string, content: string): Promise<void>;
  removeFile(relPath: string): Promise<void>;
}

export class MemoryWritableFsAdapter implements WritableFsAdapter {
  readonly id = "memory-rw";
  readonly rootLabel = "memory";
  private files = new Map<string, string>();

  constructor(initial: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(initial)) {
      this.files.set(normalizePath(k), v);
    }
  }

  async exists(relPath: string): Promise<boolean> {
    return this.files.has(normalizePath(relPath));
  }

  async readText(relPath: string): Promise<string | null> {
    return this.files.get(normalizePath(relPath)) ?? null;
  }

  async writeText(relPath: string, content: string): Promise<void> {
    this.files.set(normalizePath(relPath), content);
  }

  async removeFile(relPath: string): Promise<void> {
    this.files.delete(normalizePath(relPath));
  }

  snapshot(): Record<string, string> {
    return Object.fromEntries([...this.files.entries()].sort(([a], [b]) => a.localeCompare(b)));
  }
}

interface WritableDirHandle {
  name: string;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<WritableDirHandle>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<WritableFileHandle>;
  removeEntry(name: string): Promise<void>;
}

interface WritableFileHandle {
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}

export class BrowserWritableFsAdapter implements WritableFsAdapter {
  readonly id = "browser-rw";
  readonly rootLabel: string;

  constructor(private readonly root: WritableDirHandle) {
    this.rootLabel = root.name;
  }

  static async fromWritableDirectoryPicker(): Promise<BrowserWritableFsAdapter> {
    const anyWindow = window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: "read" | "readwrite" }) => Promise<WritableDirHandle>;
    };
    if (!anyWindow.showDirectoryPicker) {
      throw new Error("File System Access API (readwrite) is not available in this browser/webview; use Export ZIP instead.");
    }
    const handle = await anyWindow.showDirectoryPicker({ mode: "readwrite" });
    return new BrowserWritableFsAdapter(handle);
  }

  private async resolveParent(relPath: string, createDirs: boolean): Promise<{ dir: WritableDirHandle; fileName: string }> {
    const norm = normalizePath(relPath);
    if (!norm) throw new PathGuardError("Empty file path.");
    const parts = norm.split("/");
    const fileName = parts.pop()!;
    let dir = this.root;
    for (const seg of parts) {
      dir = await dir.getDirectoryHandle(seg, { create: createDirs });
    }
    return { dir, fileName };
  }

  async exists(relPath: string): Promise<boolean> {
    try {
      const { dir, fileName } = await this.resolveParent(relPath, false);
      await dir.getFileHandle(fileName, { create: false });
      return true;
    } catch {
      return false;
    }
  }

  async readText(relPath: string): Promise<string | null> {
    try {
      const { dir, fileName } = await this.resolveParent(relPath, false);
      const fh = await dir.getFileHandle(fileName, { create: false });
      const f = await fh.getFile();
      return await f.text();
    } catch {
      return null;
    }
  }

  async writeText(relPath: string, content: string): Promise<void> {
    const { dir, fileName } = await this.resolveParent(relPath, true);
    const fh = await dir.getFileHandle(fileName, { create: true });
    const w = await fh.createWritable();
    await w.write(content);
    await w.close();
  }

  async removeFile(relPath: string): Promise<void> {
    try {
      const { dir, fileName } = await this.resolveParent(relPath, false);
      await dir.removeEntry(fileName);
    } catch {
      // ignore if missing
    }
  }
}

export class NodeWritableFsAdapter implements WritableFsAdapter {
  readonly id = "node-rw";
  readonly rootLabel: string;

  constructor(private readonly rootPath: string) {
    this.rootLabel = rootPath;
  }

  private async nodeMods() {
    const fsSpec = "node:" + "fs/promises";
    const pathSpec = "node:" + "path";
    const fsp = (await import(/* @vite-ignore */ fsSpec)) as typeof import("node:fs/promises");
    const pathMod = (await import(/* @vite-ignore */ pathSpec)) as typeof import("node:path");
    return { fsp, pathMod };
  }

  private async resolveSafe(relPath: string): Promise<string> {
    const norm = normalizePath(relPath);
    if (!norm) throw new PathGuardError("Empty file path.");
    const { fsp, pathMod } = await this.nodeMods();
    const resolvedRoot = pathMod.resolve(this.rootPath);
    const target = pathMod.resolve(resolvedRoot, norm);
    if (target !== resolvedRoot && !target.startsWith(resolvedRoot + pathMod.sep)) {
      throw new PathGuardError(`Write path escapes install root: ${relPath}`);
    }
    // Check existing ancestor realpath for symlink escapes
    let probe = pathMod.dirname(target);
    while (probe && probe.startsWith(resolvedRoot)) {
      try {
        const real = await fsp.realpath(probe);
        const realRoot = await fsp.realpath(resolvedRoot);
        if (real !== realRoot && !real.startsWith(realRoot + pathMod.sep)) {
          throw new PathGuardError(`Symlink traversal rejected: ${relPath}`);
        }
        break;
      } catch (err) {
        if (err instanceof PathGuardError) throw err;
        const parent = pathMod.dirname(probe);
        if (parent === probe) break;
        probe = parent;
      }
    }
    return target;
  }

  async exists(relPath: string): Promise<boolean> {
    try {
      const { fsp } = await this.nodeMods();
      const target = await this.resolveSafe(relPath);
      await fsp.access(target);
      return true;
    } catch {
      return false;
    }
  }

  async readText(relPath: string): Promise<string | null> {
    try {
      const { fsp } = await this.nodeMods();
      const target = await this.resolveSafe(relPath);
      return await fsp.readFile(target, "utf-8");
    } catch {
      return null;
    }
  }

  async writeText(relPath: string, content: string): Promise<void> {
    const { fsp, pathMod } = await this.nodeMods();
    const target = await this.resolveSafe(relPath);
    await fsp.mkdir(pathMod.dirname(target), { recursive: true });
    await fsp.writeFile(target, content, "utf-8");
  }

  async removeFile(relPath: string): Promise<void> {
    try {
      const { fsp } = await this.nodeMods();
      const target = await this.resolveSafe(relPath);
      await fsp.unlink(target);
    } catch {
      // ignore if missing
    }
  }
}
