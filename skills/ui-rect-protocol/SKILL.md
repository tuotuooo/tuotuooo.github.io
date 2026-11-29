---
name: ui-rect-protocol
description: This skill should be used when a user describes web UI positions, sizes, overlaps, occlusion, or layout with relative words such as "上面/下面/左边/遮住/越界", or when an assistant needs to measure DOM elements before or after a CSS change. It fixes a baseline canvas, enforces rect-based notation, captures state, and includes a CDP script for comparable snapshots.
agent_created: true
---

# UI rect protocol

## Purpose

Establish one shared coordinate system for page-layout conversations. Replace ambiguous directional words with a fixed baseline canvas, explicit selectors, rect tuples, and captured state so that the user and the assistant refer to the same element in the same state.

## When to use

- The user says things like “上面两个”“被挡住了”“超出了框”“往左一点”“撑满” without naming a selector or reference frame.
- A CSS change involves position, size, gap, overlap, z-index occlusion, or bottom/right alignment.
- A previous discussion diverged because one side measured relative to the viewport and the other relative to a section or card.
- Before and after a layout edit, comparable numbers are needed in the final report.

## Core protocol

Read `references/protocol.md` for the full rules, templates, and pitfalls. Keep this short version active:

1. **Baseline canvas** — declare viewport size, zoom, devicePixelRatio, route/hash, and scroll target.
2. **Origin** — top-left corner of the current section; x goes right, y goes down.
3. **Unit** — px measured on the baseline canvas. Relative constraints must name their base (`vw`, `vh`, `%`, `fr`, `rem`).
4. **Element notation** — `selector rect=(x, y, w, h)px`; never use “上面/下面” as the only evidence.
5. **State** — include hash, scrollTop, hover/revealed state, and resource version when relevant.
6. **Target** — write the goal as a rect or an explicit relation such as `A.left = B.right + 24px`.

## Workflow

### 1. Translate the request

Convert vague phrases into the protocol above. If baseline, selector, or state is missing, infer it from the current page and state the assumption inline. Do not stall by asking for every field.

### 2. Capture a rect snapshot before editing

When the task involves positions, sizes, or overlap, run `scripts/measure_rects.mjs` first:

```bash
node scripts/measure_rects.mjs \
  --url "http://127.0.0.1:4100/#operators" \
  --selector ".hud i" \
  --selector ".nav__inner" \
  --viewport 1440x900 \
  --scroll-to "#operators" \
  --out ./rect-before.json
```

The script prints JSON to stdout and optionally writes it to `--out`. See the CLI reference in `references/protocol.md`.

### 3. Confirm alignment

Report a compact table or JSON of current rects and the inferred target. Ask for confirmation only when a wrong baseline would cause expensive rework. Otherwise proceed and state the assumption.

### 4. Apply and re-measure

After the change, rerun the script with the same baseline and compare. Include before/after rects in the final summary.

### 5. Self-check

Exhaustively grep for every selector and class involved. For removal tasks, check pseudo-elements (`::before`, `::after`), JS-generated class strings, and repeated definitions. Do not report completion on the first keyword scan alone.

## Script notes

- Browser path: set `EDGE_PATH` or `CHROME_PATH`, or pass `--edge`. The script falls back to common Windows/macOS/Linux locations.
- `--selector` may be repeated. `--selectors` accepts a comma-separated list.
- Pseudo-element selectors ending in `::before` or `::after` report computed style, not a rect, because pseudo-elements do not have `getBoundingClientRect()`.
- Console errors are captured into the `consoleErrors` field of the output.

## Output language

Match the user's language. In a Chinese conversation, write the rect table and summary in Chinese while keeping selectors, units, and JSON keys in their original form.
