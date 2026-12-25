import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveThumbConfig, ACCENT_PRESETS, VALID_LAYOUTS } from '../kit/tools/thumb.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('resolveThumbConfig handles legacy meta.json and crisp 2-4 word copy with zero warnings', () => {
  const channel = JSON.parse(fs.readFileSync(path.join(rootDir, 'kit', 'channel.json'), 'utf8'));
  const cfg = resolveThumbConfig({
    titleLines: ['RODA KERETA', 'MIRING?!'],
    accentLine: 2,
    badge: '',
  }, channel);

  assert.equal(cfg.layout, 'top-impact');
  assert.equal(cfg.accentLine, 2);
  assert.equal(cfg.accentColor.toLowerCase(), '#ffe047');
  assert.equal(cfg.tilt, -2);
  assert.ok(cfg.fontFamily.includes('Lilita One'));
  assert.deepEqual(cfg.warnings, []);
});

test('resolveThumbConfig supports bottom-impact, mood presets, CLI overrides, and tilt: 0', () => {
  const cfg = resolveThumbConfig({
    thumbLayout: 'bottom-impact',
    titleLines: ['JANGAN PERNAH', 'BARIS!'],
    accentPreset: 'danger',
    badge: '1831',
    tilt: 0,
  });
  assert.equal(cfg.layout, 'bottom-impact');
  assert.equal(cfg.accentColor, ACCENT_PRESETS.danger);
  assert.equal(cfg.tilt, 0);
  assert.equal(cfg.badge, '1831');
  assert.deepEqual(cfg.warnings, []);

  const overridden = resolveThumbConfig(
    { titleLines: ['KENAPA *13*?!'] },
    {},
    { layout: 'bottom-impact', accent: '#00FFAA' },
  );
  assert.equal(overridden.layout, 'bottom-impact');
  assert.equal(overridden.accentColor, '#00FFAA');
  assert.equal(overridden.accentLine, 1);
  assert.deepEqual(overridden.warnings, []);
});

test('resolveThumbConfig emits readability warnings without breaking legacy configs', () => {
  const cfg = resolveThumbConfig({
    titleLines: ['TENTARA DILARANG', 'BARIS DI JEMBATAN \u2014 BAHAYA?!'],
    badge: 'FAKTA SEJARAH LENGKAP',
  });
  assert.equal(cfg.warnings.length >= 4, true, cfg.warnings.join('; '));
  assert.ok(cfg.warnings.some((w) => w.includes('words')));
  assert.ok(cfg.warnings.some((w) => w.includes('chars')));
  assert.ok(cfg.warnings.some((w) => w.includes('em-dash')));
  assert.ok(cfg.warnings.some((w) => w.includes('badge')));
});

test('resolveThumbConfig rejects invalid layouts, presets, and empty/3-line titles', () => {
  assert.deepEqual([...VALID_LAYOUTS], ['top-impact', 'bottom-impact']);
  assert.throws(() => resolveThumbConfig({ titleLines: [] }), /1-2 titleLines/);
  assert.throws(() => resolveThumbConfig({ titleLines: ['A', 'B', 'C'] }), /1-2 titleLines/);
  assert.throws(() => resolveThumbConfig({ titleLines: ['A'], thumbLayout: 'diagonal' }), /invalid thumbLayout/);
  assert.throws(() => resolveThumbConfig({ titleLines: ['A'], accentPreset: 'neon' }), /invalid accentPreset/);
});

test('vendored Lilita One font and thumb.html SVG round-join template exist', () => {
  const fontPath = path.join(rootDir, 'kit', 'vendor', 'fonts', 'LilitaOne-Regular.ttf');
  assert.ok(fs.existsSync(fontPath), 'missing kit/vendor/fonts/LilitaOne-Regular.ttf');
  assert.ok(fs.statSync(fontPath).size > 15000, 'font file unexpectedly small');

  const html = fs.readFileSync(path.join(rootDir, 'kit', 'tools', 'thumb.html'), 'utf8');
  assert.ok(html.includes('/fonts/LilitaOne-Regular.ttf'));
  assert.ok(html.includes('layout-top') && html.includes('layout-bottom'));
  assert.ok(html.includes("stroke-linejoin', 'round'"));
  assert.ok(html.includes('hexLuma'));
});
