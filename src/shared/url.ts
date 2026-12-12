// Decides whether omnibar text is a URL to open or a query to search for.

const HOST_PORT = /^[\w.-]+:\d+(\/.*)?$/;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/;
const DOMAIN = /^[^\s/:?#]+\.[a-z]{2,}(:\d+)?([/?#].*)?$/i;
const SCHEME = /^(https?|file|ftp|about|data|blob|view-source|safari-web-extension):/i;

/** Returns the URL to open, or null when `input` is empty. */
export function urlOrSearch(input: string, searchEngine: string): string | null {
  const text = input.trim();
  if (text === '') return null;
  if (!/\s/.test(text)) {
    if (SCHEME.test(text)) return text;
    if (/^localhost(:\d+)?([/?#].*)?$/i.test(text) || IPV4.test(text) || HOST_PORT.test(text)) {
      return `http://${text}`;
    }
    if (DOMAIN.test(text)) return `https://${text}`;
  }
  return searchEngine.replace('%s', encodeURIComponent(text));
}
