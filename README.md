# Rubik's Cube solver — Acc 1 (@trannguyen284)

A from-scratch Kociemba two-phase solver in a single `main.ts`
(Node 22, no dependencies). It reads each scrambled cube from
`/input/<id>/cube.txt`, searches for a short solving sequence, and
writes `/output/<id>/solution.txt`.

## Approach

- Cubie model (corners + edges, orientations) with the 18 half-turn
  moves, converted from the Kociemba facelet string in the spec.
- Phase 1 reaches the G1 subgroup (oriented corners/edges, middle
  slice in place) using twist / flip / slice coordinates with BFS
  pruning tables generated at startup, including combined
  slice+twist and slice+flip tables.
- Phase 2 solves inside G1 using corner-permutation, edge-permutation
  and slice-permutation coordinates, again with BFS pruning tables,
  including combined corner+slice and edge+slice tables.
- Search: enumerate the G1 leaves for phase-1 depths 9–12 once, sort
  them by their total lower bound (phase-1 depth + phase-2 bound),
  then run phase-2 iterative deepening on the most promising leaves
  first, keeping the best total found. A leaf whose lower bound can
  no longer beat the best total is skipped. An interleaved
  two-phase search is kept as a fallback if the primary search
  finds nothing.
- The search budget is a fixed number of nodes per level — never the
  wall clock — so two runs on the same set produce byte-identical
  output. No randomness, no clock, no environment (input/output
  directories come from the harness's MAKEFUN_INPUT_DIR /
  MAKEFUN_OUTPUT_DIR, falling back to /input and /output).

## License

MIT — see LICENSE.
