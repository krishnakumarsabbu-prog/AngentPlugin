// Redacts secrets from every excerpt before it is stored or emitted.
// Also classifies files whose contents must never be read at all.

const SECRET_PATTERNS: { name: string; pattern: RegExp }[] = [
  { name: "aws-access-key", pattern: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { name: "aws-secret", pattern: /\b[a-z0-9/+=]{40}\b(?=.*aws)/gi },
  { name: "private-key", pattern: /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z ]+ )?PRIVATE KEY-----/g },
  { name: "jwt", pattern: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g },
  { name: "bearer", pattern: /\b(?:bearer|token)\s+[a-z0-9._-]{20,}\b/gi },
  { name: "gcp-key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { name: "azure-key", pattern: /\b[=A-Za-z0-9+/]{60,}==\b/g },
  { name: "github-token", pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
  { name: "slack-token", pattern: /\bxox[abp]-[A-Za-z0-9-]{10,}\b/g },
  {
    name: "credential-assignment",
    pattern: /\b((?:api[_-]?key|apikey|secret|password|passwd|pwd|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key)\s*[:=]\s*)(["']?)[^\s"']+\2/gi,
  },
  {
    name: "connection-string",
    pattern: /\b((?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp|mssql):\/\/[^:]+:)[^@/\s]+@/gi,
  },
];

const MASK = "[REDACTED]";

export class Redactor {
  redact(text: string): string {
    let out = text;
    for (const { pattern } of SECRET_PATTERNS) {
      out = out.replace(pattern, (_match, prefix?: string) => (prefix !== undefined ? prefix + MASK : MASK));
    }
    return out;
  }

  // Files whose contents are never read; only their existence is reported.
  static isSecretFile(path: string): boolean {
    const name = path.split("/").pop() ?? path;
    const lower = name.toLowerCase();
    if (lower === ".env" || lower.startsWith(".env.") || lower === ".env.local") return true;
    if (lower.endsWith(".pem") || lower.endsWith(".pfx") || lower.endsWith(".p12") || lower.endsWith(".key")) return true;
    if (lower === "id_rsa" || lower === "id_ed25519" || lower === "id_ecdsa" || lower.startsWith("id_rsa-")) return true;
    if (lower === "credentials.json" || lower === "client_secret.json" || lower === "secrets.yaml" || lower === "secrets.yml") return true;
    if (lower.endsWith(".keystore") || lower.endsWith(".jks")) return true;
    return false;
  }

  static truncate(text: string, max = 200): string {
    return text.length <= max ? text : text.slice(0, max - 1) + "\u2026";
  }

  redactExcerpt(text: string, max = 200): string {
    return Redactor.truncate(this.redact(text), max);
  }
}
