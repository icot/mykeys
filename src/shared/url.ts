// Decides whether omnibar text is a URL to open or a query to search for.

const HOST_PORT = /^[\w.-]+:\d+(\/.*)?$/;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/;
const DOMAIN = /^[^\s/:?#]+\.[a-z]{2,}(:\d+)?([/?#].*)?$/i;
const SCHEME = /^(https?|file|ftp|about|data|blob|view-source|safari-web-extension):/i;

export interface ResolvedInput {
  url: string;
  /** True when `url` is a search-engine query, false when the text was a URL. */
  search: boolean;
}

/** Returns the URL to open for `input`, or null when `input` is empty. */
export function resolveInput(input: string, searchEngine: string): ResolvedInput | null {
  const text = input.trim();
  if (text === '') return null;
  if (!/\s/.test(text)) {
    if (SCHEME.test(text)) return { url: text, search: false };
    if (/^localhost(:\d+)?([/?#].*)?$/i.test(text) || IPV4.test(text) || HOST_PORT.test(text)) {
      return { url: `http://${text}`, search: false };
    }
    if (DOMAIN.test(text)) return { url: `https://${text}`, search: false };
  }
  return { url: searchEngine.replace('%s', encodeURIComponent(text)), search: true };
}

/** Returns the URL to open, or null when `input` is empty. */
export function urlOrSearch(input: string, searchEngine: string): string | null {
  return resolveInput(input, searchEngine)?.url ?? null;
}
