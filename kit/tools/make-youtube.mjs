// Validate YOUTUBE.md against studio copy rules and export copy-paste out/youtube.txt.
// Pure Node stdlib.
// Usage: node make-youtube.mjs [YOUTUBE.md] [out/youtube.txt]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function validateYoutubeMarkdown(md) {
  const errors = [];
  if (md.includes('\u2014')) {
    errors.push('Contains forbidden em-dash character (\u2014). Use comma, period, colon, or parentheses.');
  }

  const sections = {};
  let cur = null;
  for (const rawLine of md.split(/\r?\n/)) {
    const m = /^##\s+(.+?)\s*$/.exec(rawLine);
    if (m) {
      cur = m[1].toLowerCase();
      sections[cur] = [];
    } else if (cur) {
      sections[cur].push(rawLine);
    }
  }

  const getBody = (name) => (sections[name] || []).join('\n').trim();

  const titleLines = (sections['titles'] || [])
    .map((l) => l.trim())
    .filter((l) => /^(-|\*|\d+\.)\s+/.test(l))
    .map((l) => l.replace(/^(-|\*|\d+\.)\s+/, '').trim())
    .filter(Boolean);

  if (titleLines.length === 0) {
    errors.push("Missing '## Titles' section with at least 1 bullet title.");
  }
  for (const t of titleLines) {
    if (t.length > 100) {
      errors.push(`Title exceeds 100 characters (${t.length}): "${t.slice(0, 60)}..."`);
    }
  }

  const description = getBody('description');
  if (!description) {
    errors.push("Missing or empty '## Description' section.");
  }

  const hashtagsRaw = getBody('hashtags');
  const hashtags = hashtagsRaw.match(/#[^\s#]+/g) || [];
  if (hashtags.length < 3) {
    errors.push(`Need at least 3 hashtags in '## Hashtags' (found ${hashtags.length}).`);
  }

  const tagsRaw = getBody('tags');
  const tags = tagsRaw
    .split(/[,\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (tags.length < 6) {
    errors.push(`Need at least 6 comma-separated search tags in '## Tags' (found ${tags.length}).`);
  }

  const pinnedComment = getBody('pinned comment');
  if (!pinnedComment) {
    errors.push("Missing or empty '## Pinned Comment' section.");
  }

  return {
    ok: errors.length === 0,
    errors,
    parsed: { titles: titleLines, description, hashtags, tags, pinnedComment },
  };
}

export function formatYoutubeTxt(parsed) {
  return [
    '=== OPSI JUDUL ===',
    ...parsed.titles.map((t, i) => `${i + 1}. ${t}`),
    '',
    '=== DESKRIPSI / CAPTION ===',
    parsed.description,
    '',
    parsed.hashtags.join(' '),
    '',
    '=== TAGS PENCARIAN ===',
    parsed.tags.join(', '),
    '',
    '=== PINNED COMMENT ===',
    parsed.pinnedComment,
    '',
  ].join('\n');
}

function main() {
  const mdPath = path.resolve(process.argv[2] || 'YOUTUBE.md');
  const outPath = path.resolve(process.argv[3] || path.join('out', 'youtube.txt'));
  if (!fs.existsSync(mdPath)) {
    console.error(`ERROR: missing ${mdPath}`);
    process.exit(1);
  }
  const md = fs.readFileSync(mdPath, 'utf8');
  const res = validateYoutubeMarkdown(md);
  if (!res.ok) {
    console.error(`YOUTUBE.md validation FAILED (${res.errors.length} issue(s)):`);
    for (const e of res.errors) console.error('  -', e);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, formatYoutubeTxt(res.parsed), 'utf8');
  console.log(`YOUTUBE_OK (${res.parsed.titles.length} titles, ${res.parsed.hashtags.length} hashtags, ${res.parsed.tags.length} tags) -> ${outPath}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
