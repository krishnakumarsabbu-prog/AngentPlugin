// Filesystem abstraction. All paths are repo-relative with "/" separators.
// Implementations must be read-only and never follow symlinks outside the root.

export interface FileStat {
  size: number;
  isFile: boolean;
  isDirectory: boolean;
  isSymbolicLink: boolean;
  symlinkTarget?: string;
}

export interface DirEntry {
  name: string;
  path: string; // repo-relative
  isFile: boolean;
  isDirectory: boolean;
  isSymbolicLink: boolean;
}

export interface FsAdapter {
  readonly id: string;
  listDir(path: string): Promise<DirEntry[]>;
  readText(path: string, maxBytes: number): Promise<string>;
  stat(path: string): Promise<FileStat>;
  realpath?(path: string): Promise<string>;
}
