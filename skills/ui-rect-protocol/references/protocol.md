# Rect protocol reference

## Why a protocol is needed

A page element has no single “position”. Its coordinates change depending on the reference frame:

- viewport coordinates after scrolling;
- section-local coordinates before scrolling;
- coordinates after `transform`, `zoom`, or devicePixelRatio changes;
- visible box versus layout box when another element overlaps it.

When one side says “上面两个角标” and the other measures `top:16px` relative to a section, both can be factually correct and still be discussing different things. The protocol below removes that ambiguity.

## 1. Baseline canvas

Declare these once at the start of a layout task:

| Field | Example | Why |
| --- | --- | --- |
| viewport | `1440x900` | Defines the canvas for px measurements. |
| zoom | `100%` | Browser zoom changes CSS px. |
| DPR | `1` | Device pixel ratio affects screenshots, not CSS px. |
| route/hash | `#operators` | Different sections have different scroll offsets. |
| scroll target | `#operators` aligned to top | Page scroll changes viewport rects. |
| state | hover / revealed / collapsed | Dynamic classes move elements. |
| resource version | `style.css?v=20261129g` | Prevent measuring a cached old version. |

If the user does not provide them, infer from the current page, state the assumption, and keep it fixed for every before/after measurement.

## 2. Origin and direction

- Origin: top-left corner of the active section (or an explicitly named container).
- x increases to the right; y increases downward.
- Use `rect=(x, y, w, h)` in CSS px on the baseline canvas.

For viewport-level discussion, say so explicitly: `viewport rect`, not plain `rect`.

## 3. Units

Use one primary unit and one relation unit:

- **Primary**: CSS px measured on the baseline canvas. This is the canonical number for comparison.
- **Relations**: `vw`, `vh`, `%`, `fr`, `rem` are allowed only when the base is named, e.g. `gap = 1.5vw @1440`, `width = 60% of .profile__wrap`.

Avoid mixing “大概 20px” with “4%” in the same sentence. Convert one into the other under the declared baseline.

## 4. Element notation

Always name the element with a CSS selector and a rect:

```text
.hud i:nth-child(1) rect=(121, 16, 16, 16)px
.nav__inner        rect=(0, 0, 1440, 69)px
```

When multiple elements match, include an index or count:

```text
.hud i[0] rect=(121, 873, 16, 16)px
.hud i[1] rect=(1273, 873, 16, 16)px
count=2
```

Directional words are allowed only as a supplement:

```text
“上角标” = .hud i:nth-child(1), rect=(121,16,16,16)px, 被 .nav__inner 覆盖
```

## 5. State fields to capture

Include these when they can change the measurement:

- `location.hash`
- `scrollX`, `scrollY`
- active section / `.section.in`
- hover, revealed, expanded, or collapsed classes
- computed `position`, `z-index`, `transform`, `opacity`, `visibility`
- cache-busting version of CSS/JS files

## 6. Relative expressions

Write targets as relations when the exact px should flex:

```text
A.left   = B.right + 24px
A.bottom = frame.bottom - 16px
A.width  = 60% of frame.width @1440
A.center = B.center
```

Write targets as rects when the design is fixed:

```text
目标 .hud i[0] rect=(121, 873, 16, 16)px
```

## 7. Common pitfalls

- **Fixed nav covering top elements** — measure the nav rect and compare `z-index`; do not rely on screenshot alone.
- **Scroll not at top** — `getBoundingClientRect()` is viewport-relative; re-scroll before comparing.
- **Transform / animation in progress** — wait for the transition or disable animation before measuring.
- **Pseudo-elements** — `::before` / `::after` have no `getBoundingClientRect()`. Read `getComputedStyle(el, '::after')` instead.
- **DevicePixelRatio and zoom** — screenshots may be 2x while CSS px stay 1x.
- **Cache** — bump resource versions or disable cache during measurement.
- **Dynamic class names** — JS may generate strings; grep for the string in source as well as CSS.

## 8. Communication templates

### User to assistant

```text
【基准】1440x900 @100%，DPR=1，#operators，scrollTop=0
【现状】.hud i rect=(121,16,16,16)；.nav__inner rect=(0,0,1440,69)
【问题】上角标中心 y=24 被 nav 覆盖
【目标】只留两个：.hud i:nth-child(1/2) bottom=0，删除 ::after
```

### Assistant snapshot back to user

```text
基准 1440x900 @100%，#operators，scrollY=0，缓存禁用
.hud i[0]       rect=(121, 873, 16, 16)  bottom=889
.hud i[1]       rect=(1273, 873, 16, 16) bottom=889
.nav__inner     rect=(0, 0, 1440, 69)    z-index=50
.hud::after     content=none
推断目标：保留 i[0]/i[1]，移除顶部两角与装饰线。
```

## 9. Worked example: HUD corner marks

Ambiguous request: “上边两个角标实际上没显示”.

Protocol translation:

```text
基准 1440x900，#operators 对齐顶部
.hud i:nth-child(1) rect=(121,16,16,16)  中心 y=24
.hud i:nth-child(2) rect=(1273,16,16,16) 中心 y=24
.nav__inner         rect=(0,0,1440,69)   z-index=50
结论：上两角被 nav 覆盖；下两角 rect y=873，在 nav 下方可见。
```

Target after user chose option 2:

```text
每屏 .hud 只注入 2 个 i
i[0] bottom=0 left=0
i[1] bottom=0 right=0
删除 .hud i:nth-child(3)/(4) 与 .hud::after
```

## 10. Script CLI reference

Run from any directory:

```bash
node <skill>/scripts/measure_rects.mjs \
  --url "http://127.0.0.1:4100/#operators" \
  --selector ".hud i" \
  --selector ".nav__inner" \
  --viewport 1440x900 \
  --dpr 1 \
  --scroll-to "#operators" \
  --wait 2500 \
  --out ./rect-before.json
```

Options:

| Option | Default | Description |
| --- | --- | --- |
| `--url` | required | Target URL; may include hash. |
| `--selector` | none | CSS selector; repeatable. |
| `--selectors` | none | Comma-separated selectors; simpler but breaks on commas inside selectors. |
| `--viewport` | `1440x900` | `WxH` or `W,H`. |
| `--dpr` | `1` | Device scale factor. |
| `--scroll-to` | none | `top`, `bottom`, or a CSS selector to scroll into view. |
| `--wait` | `2500` | Milliseconds to wait after navigation. |
| `--port` | random 9300-9799 | CDP debugging port. |
| `--edge` | auto | Explicit browser executable path. |
| `--user-data-dir` | temp dir | Browser profile directory. |
| `--out` | stdout only | Optional JSON output path. |

Output schema:

```json
{
  "baseline": {
    "url": "...",
    "viewport": { "width": 1440, "height": 900 },
    "dpr": 1,
    "scroll": { "x": 0, "y": 0 },
    "doc": { "width": 1440, "height": 5200 },
    "timestamp": "..."
  },
  "items": [
    {
      "selector": ".hud i",
      "count": 2,
      "elements": [
        {
          "index": 0,
          "rect": { "x": 121, "y": 873, "w": 16, "h": 16, "top": 873, "right": 137, "bottom": 889, "left": 121 },
          "style": { "position": "absolute", "zIndex": "auto", "display": "block", "visibility": "visible", "opacity": "1", "transform": "none" }
        }
      ]
    }
  ],
  "consoleErrors": []
}
```

Use the same options for the after snapshot. Compare `rect` values, not screenshots alone.
