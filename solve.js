// fast-diff: a faster drop-in for makefun-diff 1.0.0.
//
// The same answer, computed by the same rule, but with the search done in
// flat typed arrays instead of in linked path objects:
//   - Myers's greedy search runs over the texts' lines, keeping every d's
//     furthest x per diagonal in one flat Int32Array (row d starts at d*d),
//     so the search allocates nothing per step and never builds a path
//     object. Every slot the search or the walk back reads was written
//     earlier in the same call, so the table needs no initial fill;
//   - the script is rebuilt by walking the stored rows back from (D, kEnd),
//     deciding each step with the same tie-break the search used (the
//     deletion when both reach one point). The step is decided before its
//     snake is walked back, and the snake is bounded by the step it
//     follows, so a repeated line is never walked back over;
//   - the patch is then built exactly as makefun-diff builds it.
//
// Written from the rule in the competition kit (competition.yaml, RULES.txt
// and the house baseline's vendor/makefun-diff/index.js header), not copied
// from any diff library.

/** The patch's first word. */
export const FORMAT = 'makefun-diff/1';

/** The kept lines a hunk shows before and after each change run. */
export const CONTEXT = 3;

/** The op of a kept, a deleted and an inserted line, as the patch writes them. */
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function tokenize(text) {
  const lines = [];
  let start = 0;
  for (;;) {
    const idx = text.indexOf('\n', start);
    if (idx === -1) {
      if (start < text.length) lines.push(text.slice(start));
      break;
    }
    lines.push(text.slice(start, idx + 1));
    start = idx + 1;
  }
  return lines;
}

/**
 * The edit script of A into B as ops (KEEP/DELETE/INSERT), in order:
 * Myers's greedy search from the competition rule, then walked back through
 * the stored furthest-x rows.
 */

// The search's table, kept between calls as a scratch workspace: it holds no
// case data that a later call reads. Every slot the search or the walk back
// reads was written earlier in the same call (row d-1 is written in full
// before row d reads it, and the walk back reads rows 0..D only), so values
// left by an earlier case are never read. Keeping it avoids allocating and
// collecting a 64 MiB table for every case.
let scratchV = new Int32Array(1 << 24);

function myersOps(A, B) {
  const N = A.length;
  const M = B.length;
  // One flat table of furthest x per (d, k): row d starts at d*d, diagonal k
  // at + (k+d). -1 means no path reached that diagonal. It starts big
  // enough for the practice sets' edit distances and grows by doubling.
  let V = scratchV;
  const ensure = (d) => {
    const need = (d + 1) * (d + 1);
    if (need > V.length) {
      let len = V.length;
      while (len < need) len *= 2;
      const next = new Int32Array(len);
      next.set(V);
      V = next;
      scratchV = V;
    }
  };

  // d = 0: the snake from the first lines.
  let x = 0;
  let y = 0;
  while (x < N && y < M && A[x] === B[y]) {
    x++;
    y++;
  }
  ensure(0);
  V[0] = x;
  if (x >= N && y >= M) return new Int8Array(0);

  // The search: for d = 1, 2, ... and each diagonal k from -d to d in steps
  // of 2, the furthest point is one old line past the (d-1)-point on k - 1
  // (a deletion) or one new line past the (d-1)-point on k + 1 (an
  // insertion), whichever lies further into the old text, and the deletion
  // when both reach the same point; a move past either text's end is no
  // candidate. From that point the path follows every run of lines equal in
  // both as far as it goes. The first path to reach both ends is the script.
  let D = -1;
  let kEnd = 0;
  const maxD = N + M;
  for (let d = 1; d <= maxD; d++) {
    ensure(d);
    const bp = (d - 1) * (d - 1);
    const bc = d * d;
    let done = false;
    for (let k = -d, i = 0; k <= d; k += 2, i += 2) {
      const rm = k >= -d + 2 ? V[bp + i - 2] : -1;
      const ad = k <= d - 2 ? V[bp + i] : -1;
      const canRemove = rm !== -1 && rm < N;
      const canAdd = ad !== -1 && ad - k <= M;
      if (!canRemove && !canAdd) {
        V[bc + i] = -1;
        continue;
      }
      // byDeletion / byInsertion are both one less than the x the move
      // reaches, so comparing them compares the moves' x directly.
      const byDel = canRemove ? rm : -2;
      const byIns = canAdd ? ad - 1 : -2;
      let nx = byDel >= byIns ? rm + 1 : ad;
      let ny = nx - k;
      while (nx < N && ny < M && A[nx] === B[ny]) {
        nx++;
        ny++;
      }
      V[bc + i] = nx;
      if (nx >= N && ny >= M) {
        D = d;
        kEnd = k;
        done = true;
        break;
      }
    }
    if (done) break;
  }
  if (D === -1) throw new Error('makefun-diff: the search ended without reaching both ends');

  // The walk back: from (D, kEnd), each step's move is decided from the
  // stored rows exactly as the search decided it, which fixes the point the
  // step started from; the snake before that step is the lines between that
  // point and here, no more (a repeated line past it is another step's).
  const ops = new Int8Array(N + M + 1);
  let p = ops.length;
  let d = D;
  let k = kEnd;
  x = V[D * D + kEnd + D];
  y = x - kEnd;
  for (;;) {
    if (d === 0) {
      for (let t = 0; t < x; t++) ops[--p] = KEEP;
      break;
    }
    const bp = (d - 1) * (d - 1);
    const i = k + d;
    const rm = k >= -d + 2 ? V[bp + i - 2] : -1;
    const ad = k <= d - 2 ? V[bp + i] : -1;
    const canRemove = rm !== -1 && rm < N;
    const canAdd = ad !== -1 && ad - k <= M;
    if (!canRemove && !canAdd) throw new Error('makefun-diff: the walk back lost the path');
    const byDel = canRemove ? rm : -2;
    const byIns = canAdd ? ad - 1 : -2;
    if (byDel >= byIns) {
      // A deletion: the step started at (rm + 1, rm + 1 - k).
      const xs = rm + 1;
      for (let t = x - xs; t > 0; t--) ops[--p] = KEEP;
      ops[--p] = DELETE;
      k--;
      x = rm;
      y = rm - k;
    } else {
      // An insertion: the step started at (ad, ad - k).
      for (let t = x - ad; t > 0; t--) ops[--p] = KEEP;
      ops[--p] = INSERT;
      k++;
      x = ad;
      y = ad - k;
    }
    d--;
  }
  return ops.subarray(p);
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

/** make.fun's own patch of input.old into input.new, as one string. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const a = tokenize(input.old);
  const b = tokenize(input.new);
  const n = a.length;
  const m = b.length;
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const ops = myersOps(a.slice(prefix, n - suffix), b.slice(prefix, m - suffix));
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  for (let i = 0; i < ops.length;) {
    const kind = ops[i];
    let j = i + 1;
    while (j < ops.length && ops[j] === kind) j++;
    runs.push({ kind, count: j - i });
    i = j;
  }
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes.at(-1);
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks.at(-1);
    const prev = h?.at(-1);
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h.at(-1);
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', a[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', a[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', b[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', a[at]));
  }
  return out.join('');
}
