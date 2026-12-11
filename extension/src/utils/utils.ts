const IGNORED_URL_PREFIXES = [
  "chrome://",
  "chrome-extension://",
  "chrome-untrusted://",
  "chrome-search://",
  "devtools://",

  "about:",
  "moz-extension://",
  "resource://",

  "data:",
  "blob:",
  "javascript:",
  "view-source:",
  "file://",
];

export function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isIgnoredUrl(url: string): boolean {
  if (!url) return true;
  return IGNORED_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
}
