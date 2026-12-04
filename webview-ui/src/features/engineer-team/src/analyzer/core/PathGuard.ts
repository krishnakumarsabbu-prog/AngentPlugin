// All paths handled by the analyzer are repo-relative, POSIX-separated, and
// must stay inside the repo root. PathGuard enforces this centrally.

export class PathGuardError extends Error {}

export function normalizePath(input: string): string {
  if (input === "" || input === ".") return "";
  if (input.includes("\0")) throw new PathGuardError(`Path contains null byte: ${input}`);
  if (/^[a-zA-Z]:[\\/]/.test(input) || input.startsWith("\\\\")) {
    throw new PathGuardError(`Absolute Windows path rejected: ${input}`);
  }
  if (input.startsWith("/") || input.startsWith("\\")) {
    throw new PathGuardError(`Absolute path rejected: ${input}`);
  }
  const parts = input.split(/[\\/]+/).filter((p) => p.length > 0 && p !== ".");
  for (const part of parts) {
    if (part === "..") {
      throw new PathGuardError(`Path traversal rejected: ${input}`);
    }
  }
  return parts.join("/");
}

export function joinPath(base: string, child: string): string {
  if (!base) return normalizePath(child);
  if (!child) return normalizePath(base);
  return normalizePath(`${base}/${child}`);
}

export function dirname(path: string): string {
  const norm = normalizePath(path);
  const idx = norm.lastIndexOf("/");
  return idx === -1 ? "" : norm.slice(0, idx);
}

export function basename(path: string): string {
  const norm = normalizePath(path);
  const idx = norm.lastIndexOf("/");
  return idx === -1 ? norm : norm.slice(idx + 1);
}

export function extname(path: string): string {
  const b = basename(path);
  const idx = b.lastIndexOf(".");
  return idx <= 0 ? "" : b.slice(idx).toLowerCase();
}

// Checks whether a symlink target (absolute or repo-relative) escapes the root.
export function symlinkEscapesRoot(root: string, linkPath: string, target: string): boolean {
  const absRoot = root.startsWith("/") ? root : `/${root}`;
  const absLink = joinAbsolute(absRoot, linkPath);
  const resolved = target.startsWith("/") ? target : joinAbsolute(absRoot, target);
  return !resolved.startsWith(absRoot + "/") && resolved !== absRoot;
}

function joinAbsolute(base: string, rel: string): string {
  const parts = base.split("/").filter(Boolean);
  for (const seg of rel.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return "/" + parts.join("/");
}
