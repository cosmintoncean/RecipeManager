/** First web address in a piece of text, or ''. */
export const findLink = (text: string) => /https?:\/\/[^\s<>"']+/i.exec(text)?.[0].replace(/[).,;!?]+$/, '') ?? '';

/**
 * A web link worth keeping: http or https only, without the tracking parts that sharing apps add.
 * Anything else becomes '' so that nothing odd is ever handed to Windows to open.
 */
export function cleanLink(text: string): string {
  const raw = text.trim();
  if (!raw) return '';
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname.includes('.')) return '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_.*|igsh|igshid|fbclid|si)$/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return '';
  }
}
