import type { APIRoute } from 'astro';
import { loadOutlineGraph } from '../utils/outlineGraph';
import { loadLibraryPayload } from '../utils/readingLibraryPayloads';
import { slugify } from '../utils/helpers';
import { buildOutlineSearchEntries, type SearchEntry } from '../utils/outlineSearch';

export const GET: APIRoute = async () => {
  const outline = await loadOutlineGraph();
  const baseUrl = import.meta.env.BASE_URL;
  const entries: SearchEntry[] = buildOutlineSearchEntries(outline, baseUrl);
  const types = ['vsi', 'wikipedia', 'iot', 'macropaedia'] as const;
  const labels = { vsi: 'Oxford VSI', wikipedia: 'Wikipedia', iot: 'BBC In Our Time', macropaedia: 'Macropaedia' } as const;
  for (const type of types) {
    const catalog = await loadLibraryPayload(type);
    for (const item of catalog.entries) {
      const slug = 'pid' in item ? item.pid : slugify(item.title);
      const title = 'displayTitle' in item && typeof item.displayTitle === 'string' ? item.displayTitle || item.title : item.title;
      entries.push({ title, url: `${baseUrl}/${type}/${slug}`, pageType: labels[type] });
    }
  }

  return new Response(JSON.stringify(entries), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
