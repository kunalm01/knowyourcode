// Runs on every excerpt before it leaves the browser. Line numbers must not change.
const MARK = "[REDACTED]";

const KNOWN = [
  /\b(?:sk|rk|pk)[-_](?:live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{12,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{16,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
];
// password = "...", API_KEY: '...'
const ASSIGNED = /((?:password|passwd|pwd|secret|token|api[_-]?key|private[_-]?key|credential)[\w-]*["']?\s*[:=]\s*["'`])([^"'`\s]{4,})(?=["'`])/gi;
// scheme://user:password@host
const URL_AUTH = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@"']+:)([^\s/@"']+)(?=@)/gi;
const CANDIDATE = /[A-Za-z0-9+/_=-]{20,}/g;

function entropy(s: string): number {
  const counts = new Map<string, number>();
  for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) h -= (n / s.length) * Math.log2(n / s.length);
  return h;
}

// Long identifiers and file paths score fairly high too, so also require digits mixed into the letters.
const looksRandom = (s: string) => /[0-9]/.test(s) && /[A-Za-z]/.test(s) && entropy(s) > (/^[0-9a-f]+$/i.test(s) ? 3 : 3.8);

export function redactLines(lines: string[]): string[] {
  let inPem = false;
  return lines.map((line) => {
    if (/-----BEGIN [A-Z ]*PRIVATE KEY/.test(line)) inPem = true;
    if (inPem) {
      if (/-----END [A-Z ]*PRIVATE KEY/.test(line)) inPem = false;
      return MARK;
    }
    let out = line;
    for (const re of KNOWN) out = out.replace(re, MARK);
    out = out.replace(ASSIGNED, `$1${MARK}`).replace(URL_AUTH, `$1${MARK}`);
    return out.replace(CANDIDATE, (s) => (looksRandom(s) ? MARK : s));
  });
}

export function isSensitiveFile(path: string): boolean {
  const name = path.split("/").at(-1)!.toLowerCase();
  return (
    name.startsWith(".env") ||
    /\.(env|pem|key|p12|pfx|jks|keystore|crt|cer|der|asc|gpg)$/.test(name) ||
    /^(id_rsa|id_dsa|id_ecdsa|id_ed25519|\.npmrc|\.netrc|\.pypirc|\.htpasswd)/.test(name) ||
    /(credential|secret|service[-_]?account)s?[^/]*\.(json|ya?ml|toml|ini|txt)$/.test(name)
  );
}
