import { decodeEntities, normalizeText } from './text';

export interface SheetLink {
  program: string;
  classYear: number;
  url: string;
}

export const INDEX_URL =
  'https://www.wpi.edu/student-experience/resources/academic-advising/program-tracking-sheets';

/**
 * Only links inside a "<program>, Class of: <years>" list item are tracking
 * sheets; the page also links forms and templates that are not.
 */
export function parseIndexPage(html: string): SheetLink[] {
  const links: SheetLink[] = [];
  // Items nest (Applied Physics sits inside Physics), so an item's own text
  // ends at the next tag that opens or closes a list, not at its </li>.
  for (const li of html.matchAll(
    /<li[^>]*>([\s\S]*?)(?=<\/li>|<li[\s>]|<\/?ul)/gi,
  )) {
    const body = li[1];
    const label = /^([\s\S]*?),(?:\s|&nbsp;)*Class(?:\s|&nbsp;)+of\s*:/i.exec(
      body.replace(/<[^>]+>/g, m => (m.startsWith('<a') ? '\u0000' : '')),
    );
    if (!label) continue;
    const program = normalizeText(decodeEntities(label[1]));
    for (const a of body.matchAll(
      /<a\s[^>]*href="([^"]+)"[^>]*>\s*(\d{4})\s*<\/a>/gi,
    )) {
      links.push({
        program,
        classYear: Number(a[2]),
        url: new URL(decodeEntities(a[1]), 'https://www.wpi.edu').href,
      });
    }
  }
  return links;
}
