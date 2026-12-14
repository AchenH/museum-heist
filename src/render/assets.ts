import type { Theme } from '../core/types';
import propsMetaRaw from '../data/props_meta.json';

export interface PropMeta {
  name: string;
  w: number;
  h: number;
}

export const PROP_META = propsMetaRaw as Record<string, PropMeta>;

export const THEMES: Theme[] = ['public', 'ancient', 'clock', 'gallery', 'astro', 'service', 'vent'];

export interface Assets {
  images: Record<string, HTMLImageElement>;
}

const ATLAS_KEYS = [
  'p01',
  'p02',
  'p03',
  'p04',
  'p05',
  'p06',
  'p07',
  'p08',
  'camera',
  'treasures',
  'p07m2_a',
  'p07m2_b',
  'p07m2_c',
  'g02_a',
  'g02_b',
];

function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base}assets/${path}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`无法载入素材: ${src}`));
    img.src = src;
  });
}

/** Single-file build injects all images as data URLs under this global. */
function embeddedAsset(key: string): string | undefined {
  const map = (globalThis as unknown as { __MUSEUM_ASSET_DATA__?: Record<string, string> })
    .__MUSEUM_ASSET_DATA__;
  const v = map?.[key];
  return typeof v === 'string' && v.startsWith('data:') ? v : undefined;
}

export async function loadAssets(onProgress?: (done: number, total: number) => void): Promise<Assets> {
  const jobs: { key: string; src: string }[] = [];
  for (const t of THEMES) {
    jobs.push({ key: `mat:${t}:floor`, src: assetUrl(`materials/${t}_floor.png`) });
    jobs.push({ key: `mat:${t}:face`, src: assetUrl(`materials/${t}_face.png`) });
  }
  for (const a of ATLAS_KEYS) {
    jobs.push({ key: `atlas:${a}`, src: assetUrl(`atlases/${a}.png`) });
  }

  const images: Record<string, HTMLImageElement> = {};
  let done = 0;
  await Promise.all(
    jobs.map(async (job) => {
      try {
        images[job.key] = await loadImage(embeddedAsset(job.key) ?? job.src);
      } finally {
        done++;
        onProgress?.(done, jobs.length);
      }
    }),
  );
  return { images };
}

export function splitPropId(id: string): { atlas: string; index: number; col: number; row: number } {
  // p02_01 -> atlas p02, index 1
  const m = /^p(\d\d)_(\d\d)$/.exec(id);
  if (!m) throw new Error(`bad prop id ${id}`);
  const idx = Number(m[2]);
  return {
    atlas: `p${m[1]}`,
    index: idx,
    col: (idx - 1) % 4,
    row: Math.floor((idx - 1) / 4),
  };
}

export const TREASURE_CELL: Record<string, number> = {
  mask: 0,
  vase: 1,
  watch: 2,
  painting: 3,
  meteor: 4,
  crown: 5,
};
