const IGNORED_URL_PREFIXES = [
  // Chrome / Chromium internal pages & extensions
  "chrome://",
  "chrome-extension://",
  "chrome-untrusted://",
  "chrome-search://",
  "devtools://",

  // Firefox internal pages & extensions
  "about:",
  "moz-extension://",
  "resource://",

  // Non-user / synthetic / local schemes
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
