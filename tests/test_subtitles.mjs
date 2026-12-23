import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUBTITLE_STYLES, buildChunks, activeChunkAt, overlayStateAt, resolveWatermarkText,
} from '../kit/tools/subtitle_chunks.mjs';

const sample = [
  { t: 'Sialnya,', s: 0.0, e: 0.4, line: 0 },
  { t: 'parlemen', s: 0.45, e: 0.9, line: 0 },
  { t: 'menertawakan', s: 0.9, e: 1.5, line: 0 },
  { t: 'mereka', s: 1.5, e: 1.8, line: 0 },
  { t: 'karena', s: 1.8, e: 2.1, line: 0 },
  { t: 'kalah.', s: 2.1, e: 2.5, line: 0 },
  { t: 'Begini,', s: 3.3, e: 3.7, line: 1 },
  { t: 'emu', s: 3.75, e: 4.0, line: 1 },
];

test('active-baris enforces <=5 words, <=24 chars, line & gap breaks', () => {
  const chunks = buildChunks(sample, 'active-baris');
  assert.ok(chunks.length >= 3);
  for (const ch of chunks) {
    assert.ok(ch.tokens.length >= 1 && ch.tokens.length <= 5);
    const len = ch.tokens.map((x) => x.t).join(' ').length;
    if (ch.tokens.length > 1) assert.ok(len <= 24, `chunk too wide: ${len}`);
  }
});

test('punch-1-3 enforces 1-3 words and <=16 chars', () => {
  const chunks = buildChunks(sample, 'punch-1-3');
  for (const ch of chunks) {
    assert.ok(ch.tokens.length >= 1 && ch.tokens.length <= 3);
    const len = ch.tokens.map((x) => x.t).join(' ').length;
    if (ch.tokens.length > 1) assert.ok(len <= 16, `punch chunk too wide: ${len}`);
  }
});

test('punch-pop enforces 1-2 words, <=13 chars, and 4-step settled entrance pop', () => {
  assert.ok(SUBTITLE_STYLES.includes('punch-pop'));
  const chunks = buildChunks(sample, 'punch-pop');
  assert.ok(chunks.length >= 5);
  for (const ch of chunks) {
    assert.ok(ch.tokens.length >= 1 && ch.tokens.length <= 2);
    const len = ch.tokens.map((x) => x.t).join(' ').length;
    if (ch.tokens.length > 1) assert.ok(len <= 13, `punch-pop chunk too wide: ${len}`);
  }

  const s0 = overlayStateAt(chunks, 0, 30, 'punch-pop');
  const s1 = overlayStateAt(chunks, 1, 30, 'punch-pop');
  const s3 = overlayStateAt(chunks, 3, 30, 'punch-pop');
  const s6 = overlayStateAt(chunks, 6, 30, 'punch-pop');
  assert.equal(s0.activeIdx, -1);
  assert.equal(s0.popScale, 0.9);
  assert.equal(s1.popScale, 1.04);
  assert.equal(s3.popScale, 1.0);
  assert.equal(s3.key, s6.key);
});

test('activeChunkAt and overlayStateAt clear cleanly during silence gaps > 0.35s', () => {
  const chunks = buildChunks(sample, 'active-baris');
  assert.ok(activeChunkAt(chunks, 0.2) !== null);
  assert.equal(activeChunkAt(chunks, 2.95), null);
  assert.ok(activeChunkAt(chunks, 3.5) !== null);

  const stEmpty = overlayStateAt(chunks, Math.round(2.95 * 30), 30, 'active-baris');
  assert.equal(stEmpty.key, 'empty');
  assert.equal(stEmpty.chunk, null);

  // Scale pop ramps cleanly across frames 0..3 then stabilizes onto a single cached key
  const s0 = overlayStateAt(chunks, 0, 30, 'active-baris');
  const s3 = overlayStateAt(chunks, 3, 30, 'active-baris');
  const s6 = overlayStateAt(chunks, 6, 30, 'active-baris');
  assert.equal(s0.popScale, 1);
  assert.equal(s3.popScale, 1.07);
  assert.equal(s3.key, s6.key);
});

test('resolveWatermarkText returns null for empty or whitespace', () => {
  assert.equal(resolveWatermarkText(''), null);
  assert.equal(resolveWatermarkText('   '), null);
  assert.equal(resolveWatermarkText(undefined), null);
  assert.equal(resolveWatermarkText(null), null);
  assert.equal(resolveWatermarkText(' oke,sini '), 'oke,sini');
});

test('buildChunks keeps a single >24-char word intact', () => {
  const single = buildChunks([{ t: 'supercalifragilisticexpialidocious', s: 0, e: 1, line: 0 }], 'active-baris');
  assert.equal(single.length, 1);
  assert.equal(single[0].tokens.length, 1);
});
