/** Content-Security-Policy for the page. The dev server needs inline scripts, so only the build is strict. */
export function csp(apiUrl: string, build: boolean): string {
  const connect = [
    "'self'",
    new URL(apiUrl).origin,
    "https://raw.githubusercontent.com",
    "https://api.anthropic.com",
    "https://generativelanguage.googleapis.com",
    "https://api.openai.com",
  ].join(" ");
  const parts = [`connect-src ${connect}`];
  if (build) {
    parts.push(
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    );
  }
  return parts.join("; ");
}
