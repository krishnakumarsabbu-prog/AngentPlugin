import type { DirEntry, FileStat, FsAdapter } from "./FsAdapter";
import { joinPath, normalizePath } from "../core/PathGuard";

// In-memory filesystem used by tests, fixtures, and the demo mode.
export class MemoryFsAdapter implements FsAdapter {
  readonly id = "memory";
  private files = new Map<string, string>();
  private dirs = new Set<string>();
  private symlinks = new Map<string, string>();
  private root: string;

  constructor(root = "", files: Record<string, string> = {}) {
    this.root = root;
    this.dirs.add("");
    for (const [path, content] of Object.entries(files)) {
      this.writeFile(path, content);
    }
  }

  writeFile(path: string, content: string): void {
    const norm = normalizePath(path);
    this.files.set(norm, content);
    let dir = joinPath(this.root, norm);
    while (dir.length > 0) {
      this.dirs.add(dir);
      const idx = dir.lastIndexOf("/");
      dir = idx === -1 ? "" : dir.slice(0, idx);
    }
  }

  addSymlink(path: string, target: string): void {
    const norm = normalizePath(path);
    this.symlinks.set(norm, target);
    this.files.delete(norm);
  }

  async listDir(path: string): Promise<DirEntry[]> {
    const norm = joinPath(this.root, path);
    const seen = new Set<string>();
    const entries: DirEntry[] = [];
    for (const filePath of this.files.keys()) {
      if (!filePath.startsWith(norm ? norm + "/" : "")) continue;
      const rest = norm ? filePath.slice(norm.length + 1) : filePath;
      const name = rest.split("/")[0];
      if (name && !seen.has(name)) {
        seen.add(name);
        const child = joinPath(norm, name);
        const isFile = this.files.has(child);
        entries.push({
          name,
          path: joinPath(path, name),
          isFile,
          isDirectory: !isFile,
          isSymbolicLink: false,
        });
      }
    }
    for (const dirPath of this.dirs) {
      if (!dirPath.startsWith(norm ? norm + "/" : "")) continue;
      const rest = norm ? dirPath.slice(norm.length + 1) : dirPath;
      const name = rest.split("/")[0];
      if (name && !seen.has(name)) {
        seen.add(name);
        entries.push({
          name,
          path: joinPath(path, name),
          isFile: false,
          isDirectory: true,
          isSymbolicLink: false,
        });
      }
    }
    for (const linkPath of this.symlinks.keys()) {
      if (!linkPath.startsWith(norm ? norm + "/" : "")) continue;
      const rest = norm ? linkPath.slice(norm.length + 1) : linkPath;
      const name = rest.split("/")[0];
      if (name && !seen.has(name)) {
        seen.add(name);
        entries.push({
          name,
          path: joinPath(path, name),
          isFile: false,
          isDirectory: false,
          isSymbolicLink: true,
        });
      }
    }
    return entries.sort((a, b) => a.name.localeCompare(b.name));
  }

  async readText(path: string, maxBytes: number): Promise<string> {
    const norm = joinPath(this.root, path);
    const content = this.files.get(norm);
    if (content === undefined) {
      if (this.symlinks.has(norm)) throw new Error(`EISDIR or symlink: ${norm}`);
      throw new Error(`ENOENT: ${norm}`);
    }
    if (content.length > maxBytes) return content.slice(0, maxBytes);
    return content;
  }

  async stat(path: string): Promise<FileStat> {
    const norm = joinPath(this.root, path);
    if (this.files.has(norm)) return { size: this.files.get(norm)!.length, isFile: true, isDirectory: false, isSymbolicLink: false };
    if (this.symlinks.has(norm)) return { size: 0, isFile: false, isDirectory: false, isSymbolicLink: true, symlinkTarget: this.symlinks.get(norm) };
    if (this.dirs.has(norm)) return { size: 0, isFile: false, isDirectory: true, isSymbolicLink: false };
    throw new Error(`ENOENT: ${norm}`);
  }
}
