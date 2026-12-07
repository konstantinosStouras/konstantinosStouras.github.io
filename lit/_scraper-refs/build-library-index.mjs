import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const output = process.argv[2];
if (!output) throw new Error('Supply an output directory');
const site = new URL('https://www.stouras.com/lit/');
const page = await get(site, 'text');
const shardBlock = page.match(/const SHARDS = \[([\s\S]*?)\];/);
if (!shardBlock) throw new Error('Missing catalog shard configuration');
const bases = ['data/', 'data-ft50/', 'data-workingpapers/',
  ...Array.from(shardBlock[1].matchAll(/base:\s*'([^']+)'/g), match => match[1])];
const buckets = Array.from({ length: 256 }, () => new Map());
const visited = new Set();
let count = 0;

async function get(url, format = 'json') {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(response.status + ' ' + url);
      return await response[format]();
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise(resolve => setTimeout(resolve, 2000 * attempt));
    }
  }
}

function add(key, journal) {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  const bucket = buckets[hash & 255];
  if (!bucket.has(key)) bucket.set(key, journal);
}

for (const path of bases) {
  const base = new URL(path, site);
  const sources = await get(new URL('sources.json', base));
  for (const source of sources) {
    if (visited.has(source.key)) continue;
    visited.add(source.key);
    const files = source.files?.length ? source.files : [source.file];
    for (const file of files) {
      const rows = await get(new URL(file, new URL(source.base || base, site)));
      for (const row of rows) {
        const doi = String(row.DOI || '').trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').toLowerCase();
        if (doi) add('doi:' + doi, source.key);
        else if (row.Title) add('ttl:' + row.Title.trim().toLowerCase() + '|' + String(row.Year || '').trim(), source.key);
        count++;
      }
    }
  }
}
if (!count || !visited.size) throw new Error('Empty catalog');
await mkdir(output, { recursive: true });
for (const [i, bucket] of buckets.entries()) {
  await writeFile(join(output, i + '.json'), JSON.stringify(Object.fromEntries(bucket)));
}
console.log('Indexed ' + count + ' public records from ' + visited.size + ' journals and repositories.');
