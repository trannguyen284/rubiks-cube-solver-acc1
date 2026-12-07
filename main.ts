// Rubik's Cube solver — Acc 1 (@trannguyen284) entry for
// rubiks-cube-solver-01-run-20261206. Written from scratch from the
// competition spec (RULES.txt + the cubie model in the kit's
// generator/subject/cube.mjs): a Kociemba two-phase search with
// deterministic, node-count budgets (never the wall clock), so two
// runs on the same set always produce byte-identical output.
//
// The program reads /input/<id>/cube.txt for each instance and writes
// /output/<id>/solution.txt. Moves are in the half-turn metric.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const FACES = 'URFDLB';
const MOVE_NAMES = ['U', "U2", "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];

// The six face turns as cubie permutations/orientation changes
// (the spec's cube model: corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB;
// edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Compose two cubie transforms: (a then b).cp[to] = a.cp[b.cp[to]].
function compose(a, b) {
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp[i] = a.cp[b.cp[i]];
    co[i] = (a.co[b.cp[i]] + b.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = a.ep[b.ep[i]];
    eo[i] = (a.eo[b.ep[i]] + b.eo[i]) % 2;
  }
  return { cp, co, ep, eo };
}

const IDENTITY = {
  cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};

// The 18 moves: move m = face*3 + power (0 quarter, 1 half, 2 counter).
const MOVE = [];
for (let f = 0; f < 6; f++) {
  let acc = IDENTITY;
  for (let p = 0; p < 3; p++) {
    acc = compose(acc, BASIC[f]);
    MOVE.push(acc);
  }
}

// Apply move m to cubie arrays in place (via a scratch copy).
function applyMove(cp, co, ep, eo, m) {
  const mv = MOVE[m];
  const cp2 = new Array(8);
  const co2 = new Array(8);
  const ep2 = new Array(12);
  const eo2 = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp2[i] = cp[mv.cp[i]];
    co2[i] = (co[mv.cp[i]] + mv.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep2[i] = ep[mv.ep[i]];
    eo2[i] = (eo[mv.ep[i]] + mv.eo[i]) % 2;
  }
  for (let i = 0; i < 8; i++) { cp[i] = cp2[i]; co[i] = co2[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = ep2[i]; eo[i] = eo2[i]; }
}

function isSolved(cp, co, ep, eo) {
  for (let i = 0; i < 8; i++) if (cp[i] !== i || co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (ep[i] !== i || eo[i] !== 0) return false;
  return true;
}

// ---- Facelet conversion (spec: Kociemba order U,R,F,D,L,B) ----
const fidx = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fidx('U', 9), fidx('R', 1), fidx('F', 3)], [fidx('U', 7), fidx('F', 1), fidx('L', 3)],
  [fidx('U', 1), fidx('L', 1), fidx('B', 3)], [fidx('U', 3), fidx('B', 1), fidx('R', 3)],
  [fidx('D', 3), fidx('F', 9), fidx('R', 7)], [fidx('D', 1), fidx('L', 9), fidx('F', 7)],
  [fidx('D', 7), fidx('B', 9), fidx('L', 7)], [fidx('D', 9), fidx('R', 9), fidx('B', 7)],
];
const EDGE_FACELET = [
  [fidx('U', 6), fidx('R', 2)], [fidx('U', 8), fidx('F', 2)], [fidx('U', 4), fidx('L', 2)], [fidx('U', 2), fidx('B', 2)],
  [fidx('D', 6), fidx('R', 8)], [fidx('D', 2), fidx('F', 8)], [fidx('D', 4), fidx('L', 8)], [fidx('D', 8), fidx('B', 8)],
  [fidx('F', 6), fidx('R', 4)], [fidx('F', 4), fidx('L', 6)], [fidx('B', 6), fidx('L', 4)], [fidx('B', 4), fidx('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

function toFacelets(cp, co, ep, eo) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + co[i]) % 3]] = CORNER_COLOR[cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + eo[i]) % 2]] = EDGE_COLOR[ep[i]][n];
  return out.join('');
}

// ---- Coordinates ----
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function binom(n, k) {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

function twistEncode(co) {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + co[i];
  return t;
}
function twistDecode(t, co) {
  let sum = 0;
  for (let i = 0; i < 7; i++) { co[i] = t % 3; sum += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
}
function flipEncode(eo) {
  let f = 0;
  for (let i = 10; i >= 0; i--) f = f * 2 + eo[i];
  return f;
}
function flipDecode(f, eo) {
  let sum = 0;
  for (let i = 0; i < 11; i++) { eo[i] = f % 2; sum += eo[i]; f = (f / 2) | 0; }
  eo[11] = sum % 2;
}
function sliceEncode(ep) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) pos.push(i);
  // Rank so the solved cube (slice edges in slots 8..11) maps to 0.
  return 494 - (binom(pos[0], 1) + binom(pos[1], 2) + binom(pos[2], 3) + binom(pos[3], 4));
}
function sliceDecode(r, ep) {
  const rank = 494 - r;
  const pos = [0, 0, 0, 0];
  // Greedy unranking with a running remainder.
  let rem = rank;
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (binom(p + 1, k) <= rem) p++;
    rem -= binom(p, k);
    pos[k - 1] = p;
  }
  let ud = 0;
  let sl = 8;
  for (let i = 0; i < 12; i++) {
    if (pos.includes(i)) { ep[i] = sl++; }
    else { ep[i] = ud++; }
  }
}
function permEncode(p, n) {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    idx += c * FACT[n - 1 - i];
  }
  return idx;
}
function permDecode(idx, n, out, base) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(base + i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const d = (idx / f) | 0;
    idx %= f;
    out[i] = avail.splice(d, 1)[0];
  }
}
const cornerPermEncode = (cp) => permEncode(cp, 8);
function cornerPermDecode(idx, cp) { permDecode(idx, 8, cp, 0); }
const edgePermEncode = (ep) => permEncode(ep.slice(0, 8), 8);
function edgePermDecode(idx, ep) {
  permDecode(idx, 8, ep, 0);
  ep[8] = 8; ep[9] = 9; ep[10] = 10; ep[11] = 11;
}
const slicePermEncode = (ep) => permEncode([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8], 4);
function slicePermDecode(idx, ep) {
  const tmp = [0, 0, 0, 0];
  permDecode(idx, 4, tmp, 8);
  for (let i = 0; i < 8; i++) ep[i] = i;
  for (let i = 0; i < 4; i++) ep[8 + i] = tmp[i];
}

// ---- Move tables (generated once at startup, deterministic) ----
const TWIST_N = 2187;
const FLIP_N = 2048;
const SLICE_N = 495;
const CPERM_N = 40320;
const EPERM_N = 40320;
const SPERM_N = 24;
const P2MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U U2 U' D D2 D' R2 L2 F2 B2

const twistMove = new Int32Array(TWIST_N * 18);
const flipMove = new Int32Array(FLIP_N * 18);
const sliceMove = new Int32Array(SLICE_N * 18);
const cornerMove = new Int32Array(CPERM_N * 10);
const edgeMove = new Int32Array(EPERM_N * 10);
const slicePermMove = new Int32Array(SPERM_N * 10);

function buildMoveTables() {
  const co = new Array(8);
  const co2 = new Array(8);
  const eo = new Array(12);
  const eo2 = new Array(12);
  const ep = new Array(12);
  const ep2 = new Array(12);
  const cp = new Array(8);
  const cp2 = new Array(8);
  for (let t = 0; t < TWIST_N; t++) {
    twistDecode(t, co);
    for (let m = 0; m < 18; m++) {
      const mv = MOVE[m];
      for (let i = 0; i < 8; i++) co2[i] = (co[mv.cp[i]] + mv.co[i]) % 3;
      twistMove[t * 18 + m] = twistEncode(co2);
    }
  }
  for (let f = 0; f < FLIP_N; f++) {
    flipDecode(f, eo);
    for (let m = 0; m < 18; m++) {
      const mv = MOVE[m];
      for (let i = 0; i < 12; i++) eo2[i] = (eo[mv.ep[i]] + mv.eo[i]) % 2;
      flipMove[f * 18 + m] = flipEncode(eo2);
    }
  }
  for (let s = 0; s < SLICE_N; s++) {
    sliceDecode(s, ep);
    for (let m = 0; m < 18; m++) {
      const mv = MOVE[m];
      for (let i = 0; i < 12; i++) ep2[i] = ep[mv.ep[i]];
      sliceMove[s * 18 + m] = sliceEncode(ep2);
    }
  }
  for (let c = 0; c < CPERM_N; c++) {
    cornerPermDecode(c, cp);
    for (let pi = 0; pi < 10; pi++) {
      const mv = MOVE[P2MOVES[pi]];
      for (let i = 0; i < 8; i++) cp2[i] = cp[mv.cp[i]];
      cornerMove[c * 10 + pi] = cornerPermEncode(cp2);
    }
  }
  for (let e = 0; e < EPERM_N; e++) {
    edgePermDecode(e, ep);
    for (let pi = 0; pi < 10; pi++) {
      const mv = MOVE[P2MOVES[pi]];
      for (let i = 0; i < 12; i++) ep2[i] = ep[mv.ep[i]];
      edgeMove[e * 10 + pi] = permEncode(ep2.slice(0, 8), 8);
    }
  }
  for (let s = 0; s < SPERM_N; s++) {
    slicePermDecode(s, ep);
    for (let pi = 0; pi < 10; pi++) {
      const mv = MOVE[P2MOVES[pi]];
      for (let i = 0; i < 12; i++) ep2[i] = ep[mv.ep[i]];
      slicePermMove[s * 10 + pi] = slicePermEncode(ep2);
    }
  }
}

// ---- Pruning tables (BFS from solved, deterministic) ----
function bfsPrune(size, moveTable, numMoves) {
  const dist = new Int8Array(size);
  dist.fill(-1);
  dist[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur];
    for (let m = 0; m < numMoves; m++) {
      const nxt = moveTable[cur * numMoves + m];
      if (dist[nxt] < 0) {
        dist[nxt] = d + 1;
        queue[tail++] = nxt;
      }
    }
  }
  return dist;
}

let pruneTwist;
let pruneFlip;
let pruneSlice;
let pruneCorner;
let pruneEdge;
let pruneSlicePerm;
let pruneSliceTwist;
let pruneSliceFlip;
let pruneCornerSlice;
let pruneEdgeSlice;

function bfsCombined(sizeA, sizeB, moveA, moveB, numMoves) {
  const size = sizeA * sizeB;
  const dist = new Int8Array(size);
  dist.fill(-1);
  dist[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const a = (cur / sizeB) | 0;
    const b = cur % sizeB;
    const d = dist[cur];
    for (let m = 0; m < numMoves; m++) {
      const nxt = moveA[a * numMoves + m] * sizeB + moveB[b * numMoves + m];
      if (dist[nxt] < 0) {
        dist[nxt] = d + 1;
        queue[tail++] = nxt;
      }
    }
  }
  return dist;
}

function buildPruningTables() {
  pruneTwist = bfsPrune(TWIST_N, twistMove, 18);
  pruneFlip = bfsPrune(FLIP_N, flipMove, 18);
  pruneSlice = bfsPrune(SLICE_N, sliceMove, 18);
  pruneCorner = bfsPrune(CPERM_N, cornerMove, 10);
  pruneEdge = bfsPrune(EPERM_N, edgeMove, 10);
  pruneSlicePerm = bfsPrune(SPERM_N, slicePermMove, 10);
  // Combined phase-1 tables: far stronger pruning than the singles.
  pruneSliceTwist = bfsCombined(SLICE_N, TWIST_N, sliceMove, twistMove, 18);
  pruneSliceFlip = bfsCombined(SLICE_N, FLIP_N, sliceMove, flipMove, 18);
  // Combined phase-2 tables (corner/edge with the slice permutation).
  pruneCornerSlice = bfsCombined(CPERM_N, SPERM_N, cornerMove, slicePermMove, 10);
  pruneEdgeSlice = bfsCombined(EPERM_N, SPERM_N, edgeMove, slicePermMove, 10);
}

// Admissible phase-1 lower bound: max of the combined tables.
function phase1LB() {
  return lb1Of(tw, fl, sl);
}
function lb1Of(tw2, fl2, sl2) {
  const a = pruneSliceTwist[sl2 * TWIST_N + tw2];
  const b = pruneSliceFlip[sl2 * FLIP_N + fl2];
  return a > b ? a : b;
}
function lb2Of(cp, ep, sp) {
  const a = pruneCornerSlice[cp * SPERM_N + sp];
  const b = pruneEdgeSlice[ep * SPERM_N + sp];
  return a > b ? a : b;
}

// Scratch arrays for dynamic move ordering (one set per search depth,
// so recursion cannot clobber a parent's candidate list; phase 1 and
// phase 2 have separate sets because a phase-2 call nests inside phase 1).
function makeCandSet() {
  const cm = [];
  const cl = [];
  const cp = [];
  for (let d = 0; d < 32; d++) {
    cm.push(new Int32Array(18));
    cl.push(new Int32Array(18));
    cp.push(new Int32Array(18));
  }
  return { cm, cl, cp };
}
const cand1 = makeCandSet();
const cand2 = makeCandSet();
function orderMoves(set, n, depth) {
  // Insertion sort of the depth's candidates by (lb, move), deterministic.
  const cm = set.cm[depth];
  const cl = set.cl[depth];
  const cp = set.cp[depth];
  for (let i = 1; i < n; i++) {
    const mv = cm[i];
    const lb = cl[i];
    const pi = cp[i];
    let j = i - 1;
    while (j >= 0 && (cl[j] > lb || (cl[j] === lb && cm[j] > mv))) {
      cm[j + 1] = cm[j];
      cl[j + 1] = cl[j];
      cp[j + 1] = cp[j];
      j--;
    }
    cm[j + 1] = mv;
    cl[j + 1] = lb;
    cp[j + 1] = pi;
  }
}

// ---- Two-phase search (IDA*, deterministic node budgets) ----
// Returns: 0 = not found, 1 = found, 2 = global node budget exhausted.
// dfs2 also returns 3 = this phase-2 attempt's budget exhausted.
let tw = 0;
let fl = 0;
let sl = 0;
let cp2 = 0;
let ep2 = 0;
let sp2 = 0;
let nodes = 0;
let nodeLimit = 0;
let attemptLimit = 0;
let sol1 = [];
let sol2 = [];
let bestMoves = null;
let bestSol2 = null;

let initCp = null;
let initCo = null;
let initEp = null;
let initEo = null;

const opposite = (face) => (face + 3) % 6;

function dfs2(depth, maxD2, prevFace) {
  nodes++;
  if (nodes > nodeLimit) return 2;
  if (nodes > attemptLimit) return 3;
  if (cp2 === 0 && ep2 === 0 && sp2 === 0) {
    // Snapshot the phase-2 path here: the recursion pops sol2 as it
    // unwinds, so the path must be copied at the moment of success.
    bestSol2 = sol2.slice();
    return 1;
  }
  if (depth === maxD2) return 0;
  const lb = lb2Of(cp2, ep2, sp2);
  if (depth + lb > maxD2) return 0;
  // Try the most promising moves first (lowest resulting lower bound).
  const cm = cand2.cm[depth];
  const cl = cand2.cl[depth];
  const cpi = cand2.cp[depth];
  let n = 0;
  for (let pi = 0; pi < 10; pi++) {
    const m = P2MOVES[pi];
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (opposite(face) === prevFace && face > prevFace) continue;
    cm[n] = m;
    cpi[n] = pi;
    cl[n] = lb2Of(cornerMove[cp2 * 10 + pi], edgeMove[ep2 * 10 + pi], slicePermMove[sp2 * 10 + pi]);
    n++;
  }
  orderMoves(cand2, n, depth);
  for (let ci = 0; ci < n; ci++) {
    const m = cm[ci];
    const pi = cpi[ci];
    const oc = cp2;
    const oe = ep2;
    const os = sp2;
    cp2 = cornerMove[cp2 * 10 + pi];
    ep2 = edgeMove[ep2 * 10 + pi];
    sp2 = slicePermMove[sp2 * 10 + pi];
    sol2.push(m);
    const r = dfs2(depth + 1, maxD2, (m / 3) | 0);
    sol2.pop();
    cp2 = oc;
    ep2 = oe;
    sp2 = os;
    if (r !== 0) return r;
  }
  return 0;
}

function dfs1(depth, maxD1, prevFace, total) {
  nodes++;
  if (nodes > nodeLimit) return 2;
  if (tw === 0 && fl === 0 && sl === 0) {
    // Reached the G1 subgroup: replay the phase-1 moves to get the
    // cube, then search phase 2 for the rest of the solution.
    const cp = initCp.slice();
    const co = initCo.slice();
    const ep = initEp.slice();
    const eo = initEo.slice();
    for (const m of sol1) applyMove(cp, co, ep, eo, m);
    if (twistEncode(co) === 0 && flipEncode(eo) === 0 && sliceEncode(ep) === 0) {
      cp2 = cornerPermEncode(cp);
      ep2 = edgePermEncode(ep);
      sp2 = slicePermEncode(ep);
      sol2 = [];
      bestSol2 = null;
      attemptLimit = nodes + 8000;
      const r = dfs2(0, total - depth, -1);
      if (r === 1) {
        bestMoves = sol1.concat(bestSol2);
        return 1;
      }
      if (r === 2) return 2;
    }
  }
  if (depth === maxD1) return 0;
  const lb = phase1LB();
  if (depth + lb > maxD1) return 0;
  // Try the most promising moves first (lowest resulting lower bound).
  const cm = cand1.cm[depth];
  const cl = cand1.cl[depth];
  let n = 0;
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (opposite(face) === prevFace && face > prevFace) continue;
    cm[n] = m;
    cl[n] = lb1Of(twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m]);
    n++;
  }
  orderMoves(cand1, n, depth);
  for (let ci = 0; ci < n; ci++) {
    const m = cm[ci];
    const ot = tw;
    const of = fl;
    const os = sl;
    tw = twistMove[tw * 18 + m];
    fl = flipMove[fl * 18 + m];
    sl = sliceMove[sl * 18 + m];
    sol1.push(m);
    const r = dfs1(depth + 1, maxD1, (m / 3) | 0, total);
    sol1.pop();
    tw = ot;
    fl = of;
    sl = os;
    if (r !== 0) return r;
  }
  return 0;
}

function budgetFor(total) {
  if (total <= 16) return 120000;
  if (total === 17) return 200000;
  if (total === 18) return 350000;
  if (total === 19) return 500000;
  if (total === 20) return 400000;
  return 300000;
}

// Enumerate the G1 leaves at exactly phase-1 depth d1 (fixed move
// order, no phase-2 attempts while enumerating). Each leaf carries
// its phase-2 coordinates and lower bound; leaves are sorted by
// that bound so the most promising leaves are tried first.
function enumerateLeaves(d1, budget, t0, f0, s0) {
  const leaves = [];
  const enumLimit = nodes + budget;
  let t = t0;
  let f = f0;
  let s = s0;
  const stack = [];
  function dfs(d, prev) {
    nodes++;
    if (nodes > enumLimit || leaves.length >= 20000) return;
    if (d === d1) {
      if (t === 0 && f === 0 && s === 0) {
        const cp = initCp.slice();
        const co = initCo.slice();
        const ep = initEp.slice();
        const eo = initEo.slice();
        for (const m of stack) applyMove(cp, co, ep, eo, m);
        if (twistEncode(co) === 0 && flipEncode(eo) === 0 && sliceEncode(ep) === 0) {
          const c2 = cornerPermEncode(cp);
          const e2 = edgePermEncode(ep);
          const s2 = slicePermEncode(ep);
          leaves.push({ moves: stack.slice(), cp: c2, ep: e2, sp: s2, lb2: lb2Of(c2, e2, s2), attempts: 0 });
        }
      }
      return;
    }
    if (d + lb1Of(t, f, s) > d1) return;
    for (let m = 0; m < 18; m++) {
      const face = (m / 3) | 0;
      if (face === prev) continue;
      if (opposite(face) === prev && face > prev) continue;
      const ot = t;
      const of = f;
      const os = s;
      t = twistMove[t * 18 + m];
      f = flipMove[f * 18 + m];
      s = sliceMove[s * 18 + m];
      stack.push(m);
      dfs(d + 1, face);
      stack.pop();
      t = ot;
      f = of;
      s = os;
      if (nodes > enumLimit || leaves.length >= 20000) return;
    }
  }
  dfs(0, -1);
  leaves.sort((a, b) => a.lb2 - b.lb2);
  return leaves;
}

// Primary search: enumerate the G1 leaves for phase-1 depths 9..12
// once, sort them by their total lower bound (d1 + phase-2 lb), and
// for each leaf run phase-2 iterative deepening, keeping the best
// total found. Once a total is found, only leaves whose lower bound
// beats it are still tried.
function solvePrimary(t0, f0, s0, lb1) {
  const enumBudget = { 9: 100000, 10: 500000, 11: 3000000, 12: 10000000 };
  const d1Min = Math.max(lb1, 9);
  const allLeaves = [];
  for (let d1 = d1Min; d1 <= 12; d1++) {
    const leaves = enumerateLeaves(d1, enumBudget[d1] || 1000000, t0, f0, s0);
    for (const leaf of leaves) leaf.d1 = d1;
    allLeaves.push(...leaves);
    if (nodes > nodeLimit) break;
  }
  allLeaves.sort((a, b) => (a.d1 + a.lb2) - (b.d1 + b.lb2) || a.lb2 - b.lb2 || a.d1 - b.d1);
  let best = null;
  let bestTotal = 26;
  const perLeafBudget = 600000;
  for (const leaf of allLeaves) {
    if (leaf.d1 + leaf.lb2 >= bestTotal) break;
    const maxD2 = Math.min(bestTotal - leaf.d1 - 1, leaf.lb2 + 10);
    const leafNodes0 = nodes;
    for (let d2 = leaf.lb2; d2 <= maxD2; d2++) {
      const remaining = perLeafBudget - (nodes - leafNodes0);
      if (remaining <= 0) break;
      cp2 = leaf.cp;
      ep2 = leaf.ep;
      sp2 = leaf.sp;
      sol2 = [];
      bestSol2 = null;
      attemptLimit = nodes + remaining;
      const r = dfs2(0, d2, -1);
      if (r === 1) {
        const total = leaf.d1 + bestSol2.length;
        if (total < bestTotal) {
          bestTotal = total;
          best = leaf.moves.concat(bestSol2);
        }
        break;
      }
      if (r === 2 || r === 3) break;
      if (nodes > nodeLimit) break;
    }
    if (nodes > nodeLimit) break;
  }
  return best;
}

function solveCube(facelets) {
  const cube = fromFacelets(facelets);
  if (!cube) return null;
  if (isSolved(cube.cp, cube.co, cube.ep, cube.eo)) return [];
  initCp = cube.cp.slice();
  initCo = cube.co.slice();
  initEp = cube.ep.slice();
  initEo = cube.eo.slice();
  const t0 = twistEncode(cube.co);
  const f0 = flipEncode(cube.eo);
  const s0 = sliceEncode(cube.ep);
  tw = t0;
  fl = f0;
  sl = s0;
  const lb1 = phase1LB();
  // Primary: best-leaves-first search, generous global node budget.
  nodes = 0;
  nodeLimit = 30000000;
  const primary = solvePrimary(t0, f0, s0, lb1);
  if (primary) return primary;
  // Fallback: the interleaved search, longer totals.
  const start = Math.max(16, lb1);
  for (let total = start; total <= 21; total++) {
    nodes = 0;
    nodeLimit = budgetFor(total);
    tw = t0;
    fl = f0;
    sl = s0;
    sol1 = [];
    bestMoves = null;
    if (dfs1(0, Math.min(total, 12), -1, total) === 1) return bestMoves;
  }
  for (let total = 22; total <= 25; total++) {
    nodes = 0;
    nodeLimit = 600000;
    tw = t0;
    fl = f0;
    sl = s0;
    sol1 = [];
    bestMoves = null;
    if (dfs1(0, Math.min(total, 14), -1, total) === 1) return bestMoves;
  }
  return null;
}

// ---- Input / output ----
function resolveDirs() {
  // The harness hands the mounts to the program as environment
  // variables on every driver (MAKEFUN_INPUT_DIR for /input,
  // MAKEFUN_OUTPUT_DIR for /output); /input and /output are the
  // fallbacks inside a container.
  const envIn = process.env.MAKEFUN_INPUT_DIR;
  const envOut = process.env.MAKEFUN_OUTPUT_DIR;
  if (envIn && fs.existsSync(envIn)) {
    return { inputDir: envIn, outputDir: envOut || '/output' };
  }
  if (fs.existsSync('/input') && fs.statSync('/input').isDirectory()) {
    return { inputDir: '/input', outputDir: '/output' };
  }
  if (process.argv[2] && fs.existsSync(process.argv[2])) {
    return { inputDir: process.argv[2], outputDir: process.argv[3] || path.resolve('output') };
  }
  if (fs.existsSync(path.resolve('input'))) {
    return { inputDir: path.resolve('input'), outputDir: path.resolve('output') };
  }
  return { inputDir: null, outputDir: null };
}

function main() {
  const { inputDir, outputDir } = resolveDirs();
  if (!inputDir) {
    process.stderr.write('no input directory found\n');
    process.exit(1);
  }
  buildMoveTables();
  buildPruningTables();
  const ids = fs.readdirSync(inputDir)
    .filter((name) => {
      const p = path.join(inputDir, name);
      return fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, 'cube.txt'));
    })
    .sort();
  for (const id of ids) {
    const facelets = fs.readFileSync(path.join(inputDir, id, 'cube.txt'), 'utf8').trim();
    const moves = solveCube(facelets);
    const outDir = path.join(outputDir, id);
    fs.mkdirSync(outDir, { recursive: true });
    const text = moves ? moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n' : '';
    fs.writeFileSync(path.join(outDir, 'solution.txt'), text, 'utf8');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}

export {
  buildMoveTables, buildPruningTables, solveCube, fromFacelets, toFacelets,
  applyMove, isSolved, twistEncode, flipEncode, sliceEncode,
  cornerPermEncode, edgePermEncode, slicePermEncode,
  twistDecode, flipDecode, sliceDecode, cornerPermDecode, edgePermDecode, slicePermDecode,
  MOVE, MOVE_NAMES, P2MOVES,
  twistMove, flipMove, sliceMove, cornerMove, edgeMove, slicePermMove,
};
export function getPrune() {
  return { pruneTwist, pruneFlip, pruneSlice, pruneCorner, pruneEdge, pruneSlicePerm, pruneSliceTwist, pruneSliceFlip, pruneCornerSlice, pruneEdgeSlice };
}
