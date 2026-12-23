import test from 'node:test';
import assert from 'node:assert/strict';
import { validateYoutubeMarkdown, formatYoutubeTxt } from '../kit/tools/make-youtube.mjs';

const GOOD = `# YouTube Pack

## Titles
- Militer Australia Bawa Senapan Mesin Lawan Burung, dan Kalah (1932)
- 10.000 Peluru Cuma Kena 986 Emu: Perang Paling Absurd di Sejarah
- Kenapa Tentara Australia Bisa Kalah Perang Melawan Burung?

## Description
Bulan November 1932, pemerintah Australia mengirim pasukan artileri melawan 20.000 emu di Australia Barat.

Menurut kamu, siapa sebenarnya yang menang strategi di kejadian ini?

## Hashtags
#Shorts #SejarahUnik #GreatEmuWar

## Tags
perang emu, great emu war 1932, sejarah unik australia, fakta sejarah lucu, mayor meredith, animasi sejarah 3d

## Pinned Comment
Bayangkan kamu jadi Mayor Meredith, strategi apa yang bakal kamu pakai?
`;

test('valid YOUTUBE.md passes and formats copy-paste txt', () => {
  const res = validateYoutubeMarkdown(GOOD);
  assert.equal(res.ok, true, res.errors.join('; '));
  assert.equal(res.parsed.titles.length, 3);
  const txt = formatYoutubeTxt(res.parsed);
  assert.ok(txt.includes('#Shorts #SejarahUnik #GreatEmuWar'));
  assert.ok(!txt.includes('\u2014'));
});

test('rejects em-dash, >100-char title, <3 hashtags, <6 tags', () => {
  const bad = GOOD
    .replace('1932)', '1932) ' + 'x'.repeat(60))
    .replace('Australia Barat.', 'Australia Barat \u2014 aneh sekali.')
    .replace('#Shorts #SejarahUnik #GreatEmuWar', '#Shorts #Satu')
    .replace(
      'perang emu, great emu war 1932, sejarah unik australia, fakta sejarah lucu, mayor meredith, animasi sejarah 3d',
      'a, b, c',
    );
  const res = validateYoutubeMarkdown(bad);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('em-dash')));
  assert.ok(res.errors.some((e) => e.includes('100')));
  assert.ok(res.errors.some((e) => e.includes('hashtag')));
  assert.ok(res.errors.some((e) => e.includes('tag')));
});

test('rejects missing Description, Pinned Comment, and empty Titles', () => {
  const minimal = '# YouTube Pack\n\n## Titles\n\n## Hashtags\n#Shorts #SejarahUnik #GreatEmuWar\n\n## Tags\na, b, c, d, e, f\n';
  const res = validateYoutubeMarkdown(minimal);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('Titles')));
  assert.ok(res.errors.some((e) => e.includes('Description')));
  assert.ok(res.errors.some((e) => e.includes('Pinned Comment')));
});
