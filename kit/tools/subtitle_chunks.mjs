// Subtitle chunking, active-word state solver, and watermark text guard (zero external dependencies).

export const SUBTITLE_STYLES = ['active-baris', 'punch-1-3', 'punch-pop'];
const PUNCH_POP_CURVE = [0.9, 1.04, 1.02, 1.0];

export function resolveWatermarkText(text) {
  if (!text) return null;
  const trimmed = String(text).trim();
  return trimmed.length > 0 ? trimmed : null;
}

const endsSentence = (t) => /[.!?]$/.test(t);
const endsComma = (t) => /[,;:]$/.test(t);

/** Group subtitle tokens ({t, s, e, line}) into readable display chunks for active-baris, punch-1-3, or punch-pop. */
export function buildChunks(tokens, style = 'active-baris', maxGapSec = 0.35) {
  const isPunchPop = style === 'punch-pop';
  const isPunch = style === 'punch-1-3' || isPunchPop;
  const maxWords = isPunchPop ? 2 : style === 'punch-1-3' ? 3 : 5;
  const maxChars = isPunchPop ? 13 : style === 'punch-1-3' ? 16 : 24;
  const chunks = [];
  let cur = [];

  const flush = () => {
    if (cur.length === 0) return;
    chunks.push({
      tokens: cur,
      s: cur[0].s,
      e: cur[cur.length - 1].e,
      line: cur[0].line ?? 0,
    });
    cur = [];
  };

  for (const tok of tokens || []) {
    if (cur.length > 0) {
      const prev = cur[cur.length - 1];
      const gap = tok.s - prev.e;
      const nextText = [...cur, tok].map((x) => x.t).join(' ');
      const splitBefore =
        (tok.line ?? 0) !== (prev.line ?? 0) ||
        gap > maxGapSec ||
        cur.length >= maxWords ||
        nextText.length > maxChars;
      if (splitBefore) flush();
    }
    cur.push(tok);
    const hardBreak =
      endsSentence(tok.t) ||
      (endsComma(tok.t) && (isPunch || cur.length >= 2));
    if (hardBreak) flush();
  }
  flush();
  return chunks;
}

/** Find the active chunk at timeSec, returning null during silence gaps > maxGapSec. */
export function activeChunkAt(chunks, timeSec, maxGapSec = 0.35) {
  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    if (timeSec >= ch.s && timeSec <= ch.e) return { chunk: ch, index: i };
    if (i + 1 < chunks.length) {
      const nxt = chunks[i + 1];
      const gap = nxt.s - ch.e;
      if (timeSec > ch.e && timeSec < nxt.s) {
        return gap <= maxGapSec ? { chunk: ch, index: i } : null;
      }
    }
  }
  return null;
}

/** Compute deterministic sparse-cacheable overlay state at frame `f`. */
export function overlayStateAt(chunks, frame, fps = 30, style = 'active-baris', maxGapSec = 0.35) {
  const timeSec = frame / fps;
  const hit = activeChunkAt(chunks, timeSec, maxGapSec);
  if (!hit) return { key: 'empty', chunk: null, activeIdx: -1, popScale: 1 };
  const { chunk, index } = hit;
  if (style === 'punch-1-3') {
    return { key: `p_${index}`, chunk, activeIdx: -1, popScale: 1 };
  }
  if (style === 'punch-pop') {
    const popStep = Math.max(0, Math.min(3, Math.round(frame - chunk.s * fps)));
    return { key: `pp_${index}_${popStep}`, chunk, activeIdx: -1, popScale: PUNCH_POP_CURVE[popStep] };
  }
  let activeIdx = -1;
  let popStep = 0;
  for (let idx = 0; idx < chunk.tokens.length; idx++) {
    const tok = chunk.tokens[idx];
    const active =
      timeSec >= tok.s &&
      (timeSec <= tok.e || (idx + 1 < chunk.tokens.length && timeSec < chunk.tokens[idx + 1].s));
    if (active) {
      activeIdx = idx;
      popStep = Math.max(0, Math.min(3, Math.round(frame - tok.s * fps)));
      break;
    }
  }
  const popScale = activeIdx >= 0 ? Number((1 + 0.07 * (popStep / 3)).toFixed(3)) : 1;
  return {
    key: `a_${index}_${activeIdx}_${popStep}`,
    chunk,
    activeIdx,
    popScale,
  };
}
