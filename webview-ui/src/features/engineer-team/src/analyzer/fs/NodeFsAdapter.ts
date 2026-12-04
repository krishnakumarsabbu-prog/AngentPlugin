import type { DirEntry, FileStat, FsAdapter } from "./FsAdapter";
import { normalizePath } from "../core/PathGuard";

// Node adapter used by the extension host and the CLI. The import is dynamic so
// browser bundles never pull in node builtins at module scope.
export class NodeFsAdapter implements FsAdapter {
  readonly id = "node";
  private root: string;
  private fsp: typeof import("node:fs/promises") | null = null;

  constructor(root: string) {
    this.root = root;
  }

  private async fs(): Promise<typeof import("node:fs/promises")> {
    if (!this.fsp) {
      this.fsp = await import(/* @vite-ignore */ "node:fs/promises");
    }
    return this.fsp;
  }

  private abs(repoRelative: string): string {
    const norm = normalizePath(repoRelative);
    return norm ? `${this.root}/${norm}` : this.root;
  }

  async listDir(path: string): Promise<DirEntry[]> {
    const fs = await this.fs();
    const dirents = await fs.readdir(this.abs(path), { withFileTypes: true });
    return dirents
      .filter((d) => !d.isBlockDevice() && !d.isCharacterDevice() && !d.isFIFO() && !d.isSocket())
      .map((d) => ({
        name: d.name,
        path: path ? `${path}/${d.name}` : d.name,
        isFile: d.isFile(),
        isDirectory: d.isDirectory(),
        isSymbolicLink: d.isSymbolicLink(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async readText(path: string, maxBytes: number): Promise<string> {
    const fs = await this.fs();
    const buf = await fs.readFile(this.abs(path));
    return buf.subarray(0, maxBytes).toString("utf-8");
  }

  async stat(path: string): Promise<FileStat> {
    const fs = await this.fs();
    const st = await fs.lstat(this.abs(path));
    let symlinkTarget: string | undefined;
    if (st.isSymbolicLink()) {
      try {
        symlinkTarget = await fs.readlink(this.abs(path));
      } catch {
        symlinkTarget = undefined;
      }
    }
    return {
      size: st.size,
      isFile: st.isFile(),
      isDirectory: st.isDirectory(),
      isSymbolicLink: st.isSymbolicLink(),
      symlinkTarget,
    };
  }

  async realpath(path: string): Promise<string> {
    const fs = await this.fs();
    return fs.realpath(this.abs(path));
  }
}
