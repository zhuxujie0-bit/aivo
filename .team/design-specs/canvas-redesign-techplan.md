All ground-truth claims confirmed. The upscale route ignores any `mode` param (body destructures `{ imageUrl }` only), `@keyframes spin` is in an inline `<style>` at L3497-3498, and the middleware `PROTECTED_PREFIXES` does NOT include `/api/ai-tool`, `/api/download`, or `/api/export` — confirming the high-severity security findings.

I now have everything verified. Producing the merged build-ready plan.

---

# Canvas Redesign — Build-Ready Implementation Plan (C1–C8)

> Appendix to `canvas-redesign.md`. Anchored to the **live 3511-line** `src/app/agent/inspiration/page.tsx` (HEAD on `fix/video-async-poll`), verified 2026-06-10. All four subsystem designs and the verified review findings are folded in; every high/medium finding is resolved inline (marked **[R-resolved]**).
>
> **Line numbers below are HEAD-verified.** Re-grep before each chunk — edits shift anchors. Use the symbol anchors (function names, `data-*` attrs) as the durable references; line numbers are guidance.

---

## 0. Cross-Cutting Foundations (do these FIRST — they unblock and de-risk C1–C8)

These five foundations are prerequisites. They are not a chunk; they are the substrate every chunk builds on. Land them as **F0** before C1.

### F0.1 — Security & cost gate (BLOCKER — one-line middleware fix, ship before any other canvas code)

The redesign moves the AI-tool routes from a buried top toolbar into a prominent per-image side menu and adds one-click 全选 + batch fan-out. The live `src/middleware.ts` `PROTECTED_PREFIXES` does **not** include `/api/ai-tool`, `/api/download`, or the new `/api/export` — so today these are **100% unauthenticated** paid FAL drains (upscale = aura-sr 4×, maxDuration 180). **[R-resolved: 3× high SECURITY findings]**

```ts
// src/middleware.ts — PROTECTED_PREFIXES
const PROTECTED_PREFIXES = [
  '/agent', '/api/generate', '/api/expand-prompt', '/api/upload',
  '/api/add-overlay', '/api/generate-detail-page', '/api/payment/create',
  '/api/video-status',
  '/api/ai-tool',   // NEW — cutout/upscale/recolor/scene are paid FAL calls
  '/api/download',  // NEW — server-side fetch proxy
  '/api/export',    // NEW — see C7 (must exist in this list, not just the matcher glob)
];
```

- The `config.matcher` glob only decides which paths *run* middleware; the actual auth gate is this explicit allowlist. **Do not rely on the `/api/*` glob for auth** (Design D's claim that the glob covers `/api/export` is factually wrong).
- **SSRF**: `/api/export` (and the existing `/api/download`) fetch arbitrary caller-supplied `images[].url` server-side and return bytes. Add a host allowlist before any `fetch()`:
  ```ts
  // src/lib/url-allowlist.ts (NEW, shared)
  const ALLOWED_HOSTS = [/\.fal\.media$/, /\.fal\.ai$/, /fal\.run$/, /v3\.fal\.media$/];
  export function isAllowedImageHost(u: string): boolean {
    try { const h = new URL(u).hostname; return ALLOWED_HOSTS.some(re => re.test(h)); }
    catch { return false; }
  }
  ```
  Apply in both `/api/export` and (retrofit) `/api/download`. Reject non-allowlisted with 400.
- **Rate-limit / concurrency** is handled at the client (C2.5 batch queue), but flag a server-side per-cookie limit on `/api/ai-tool/*` as a fast-follow.

### F0.2 — Performance foundation (BLOCKER — prerequisite, not optimization) **[R-resolved: 5× high PERF findings]**

The canvas lives in a single ~3500-line component with **no `React.memo`, no per-item child component, no `useMemo`** around the render. Every `setState` (including per-mousemove `setCanvasImages`/`setCanvasOffset`) re-renders the *entire* tree: chat list (`messages.map` L1557+), sidebar, all option lists, plus all N canvas items. Designs A/B/D all add per-frame state writes on top of this. Without fixing it, the "many items" target is unreachable.

**Required before C1 ships:**

1. **Extract a memoized item node.** Pull the per-item JSX (current L3156-3211 inline `canvasImages.map(...)`) into:
   ```tsx
   const CanvasItemNode = React.memo(function CanvasItemNode(props: {
     item: CanvasItem; isSelected: boolean; zoom: number;
     onPointerDownItem: (e, id) => void; /* handle callbacks, all stable via useCallback */
   }) { /* renders one item + its handles */ });
   ```
   Pass only primitives + stable callbacks so unchanged items bail out of reconcile. The map becomes `canvasItems.map(it => <CanvasItemNode key={it.id} .../>)`.

2. **Imperative drag path.** During an *active* gesture (pan / item-move / resize / rotate / group), do **not** call `setState` per `mousemove`. Instead:
   - **Pan**: hold `contentLayerRef` to the transformed content `<div>` (L3148-3152) and write `contentLayerRef.current.style.transform` directly each move; commit `setCanvasOffset` **once on pointerup**. This removes full-tree reconcile from the pan hot path entirely. **[R-resolved: "pan re-renders whole world" high]**
   - **Item/group move & resize & rotate**: write `transform`/`left`/`top`/`width` directly on the dragged node(s) via refs each move; commit one `setCanvasItems` on pointerup. **[R-resolved: "per-mousemove setCanvasItems" high]**
   - The marquee rubber-band stays React state (it's one small element) but reads from refs.

3. **Window-level pointer listeners during gestures.** Attach native `pointermove`/`pointerup` on `window` at gesture start; detach on end. This (a) fixes the "drag aborts when cursor leaves viewport" gap uniformly for pan/marquee/resize/rotate (today only the single resize handle uses window listeners), and (b) is the only way to decouple drag updates from React's synthetic-event reconcile. **[R-resolved: "no window-level pointer listeners" + "resize works off-screen but pan doesn't" medium]**

4. **No static `will-change`.** Apply `will-change: transform` only on the actively-dragged node, removed on pointerup. Static `will-change` pins GPU layers permanently. **[R-resolved: B.3 compositing high]**

5. **Large-bitmap guard.** A 4×-upscaled fal image (4000px) composited at `scale(0.55–4)` forces re-raster of a huge texture on every pan/zoom. Render images at *display* size: cap the `<img>` intrinsic via a downscaled display URL where available, or accept the texture but ensure no `box-shadow`/`backdrop-filter` blur sits on the same node during transform. **[R-resolved: B.3 large-image high]**

> **Ownership rule (resolves the cross-design merge conflict):** **Subsystem B owns `canvasDragRef`/`CanvasDrag` and the three mouse handlers (`onMouseDown`/`Move`/`Up`).** A, C, D layer onto B's union, never the legacy `{itemId}` shape. **Build order is hard: F0 → C1(A) → C5-model(B.1) → C2(C) → C3(B handles) → C4(B groups) → C6(D undo) → C7(D export) → C8.** See §"Build Order Reconciliation" below — the `CanvasItem` rename (B.1) is pulled *forward* to right after C1 so C2/C6/C7 write against the final name. **[R-resolved: "same 3 handlers, no merge order" + "B sole owner" medium/high]**

### F0.3 — `CanvasItem` discriminated-union refactor (FOUNDATION — land immediately after C1, before C2)

This is the model every later chunk consumes. Pulling it forward (rather than at C5 per the original spec) means C2/C6/C7 never write against the soon-renamed `canvasImages`. Text rendering/editing (the actual C5 *feature*) still lands at C5; only the **type + rename + geometry fields** move forward.

**Replace L39:**
```ts
type Vec = { x: number; y: number };

type BaseItem = {
  id: string;
  x: number;          // local box top-left, canvas-space
  y: number;
  width: number;      // KEEP the name "width" — renaming to w is pure churn (4 write-sites)
  rotation: number;   // degrees, clockwise, pivot = box CENTER. default 0
  hidden?: boolean;   // layer-panel visibility (C8); render + hit-test skip when true
};
type ImageItem = BaseItem & {
  kind: "image";
  url: string;
  aspect: number;       // naturalHeight/naturalWidth. captured at ADD time (see below). default 0.75
  aspectLoaded?: boolean; // true once real aspect known — gates handles (C3)
  sourcePrompt?: string;  // for 重新生成; undefined for AI-tool/uploaded/merged results
};
type TextItem = BaseItem & {
  kind: "text";
  text: string;
  fontSize: number;   // canvas-space px
  color: string;      // brand-locked at UI layer
};
type CanvasItem = ImageItem | TextItem;
```

**Resolve `aspect` capture WITHOUT an onLoad re-render storm. [R-resolved: 3× findings — "onLoad shrinks hit-area", "onLoad save-echo/undo pollution", "rotation pivots wrong pre-load"]**

The reviews show three independent problems with B's "capture aspect via canvas `<img onLoad>`": (1) explicit wrapper height = `width*aspect` with default 0.75 makes the hit-wrapper *smaller* than a tall image's visible pixels pre-load → unclickable bottom; (2) `onLoad` `setCanvasItems` re-fires on rehydrate → save-echo + potential undo pollution; (3) handles render detached until load. **Resolution — capture aspect at ADD time, not via canvas onLoad:**

- `addImageToCanvas(url, sourcePrompt?)` pre-loads the image off-DOM to read natural dims *before* pushing the item, so `aspect`/`aspectLoaded:true` are set on first paint:
  ```ts
  const addImageToCanvas = useCallback((url: string, sourcePrompt?: string) => {
    const probe = new Image();
    probe.onload = () => {
      const aspect = probe.naturalHeight / probe.naturalWidth || 0.75;
      commitHistory();                          // D undo snapshot (see C6) — BEFORE the push
      setCanvasItems(prev => { /* center-placement math, push {kind:"image", aspect, aspectLoaded:true, ...} */ });
    };
    probe.onerror = () => { /* push with aspect 0.75, aspectLoaded:false; toast on hard fail */ };
    probe.src = url;
  }, [commitHistory]);
  ```
  The chat thumbnails are already loaded, so this probe resolves from cache instantly for the common re-add path (L1928/L1946). The canvas `<img>` keeps **no** `onLoad` state-write → zero re-render storm, zero rehydrate echo, zero undo pollution.
- The wrapper height = `width*aspect` is now correct on first paint, so the hit-wrapper always matches the rendered image. The `<img>` keeps `pointerEvents:none`; `closest('[data-canvas-item]')` on the correctly-sized wrapper is rotation-correct.
- **Persisted items rehydrate with `aspect`/`aspectLoaded` already set** (C7 persists them) → no recompute on mount.

**Geometry helpers** (new, near `addImageToCanvas`; pure functions, used by C3/C4):
```ts
function itemHeight(it: CanvasItem): number {
  return it.kind === "image" ? it.width * it.aspect : textHeight(it);
}
function localBox(it: CanvasItem) { return { x: it.x, y: it.y, w: it.width, h: itemHeight(it) }; }
function boxCenter(b) { return { x: b.x + b.w/2, y: b.y + b.h/2 }; }
function rad(d) { return d * Math.PI/180; }
function rotatePt(p, c, deg) { const s=Math.sin(rad(deg)), co=Math.cos(rad(deg)), dx=p.x-c.x, dy=p.y-c.y;
  return { x: c.x + dx*co - dy*s, y: c.y + dx*s + dy*co }; }
function worldCorners(it) { const b=localBox(it), c=boxCenter(b);
  return [{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.h},{x:b.x,y:b.y+b.h}].map(p=>rotatePt(p,c,it.rotation)); }
function worldAABB(it) { const cs=worldCorners(it), xs=cs.map(p=>p.x), ys=cs.map(p=>p.y), x=Math.min(...xs), y=Math.min(...ys);
  return { x, y, w: Math.max(...xs)-x, h: Math.max(...ys)-y }; }
```
`textHeight` (memoized per `text|fontSize|width` via a `WeakMap` keyed on item identity to avoid repeated codepoint-array spreads — **[R-resolved: B.6.3 low]**):
```ts
const _textHCache = new WeakMap<TextItem, {k:string; h:number}>();
const TEXT_LINE_HEIGHT = 1.3;
function textHeight(it: TextItem): number {
  const k = `${it.text}|${it.fontSize}|${it.width}`; const c = _textHCache.get(it);
  if (c && c.k === k) return c.h;
  const advance = it.fontSize * 0.6;
  const cpl = Math.max(1, Math.floor(it.width / advance));
  const lines = Math.max(1, Math.ceil([...it.text].length / cpl), (it.text.match(/\n/g)?.length ?? 0) + 1);
  const h = lines * it.fontSize * TEXT_LINE_HEIGHT;
  _textHCache.set(it, { k, h }); return h;
}
```

**Full rename inventory — re-grepped against HEAD (do every one; `tsc --noEmit` is the gate). [R-resolved: "union misses live call-sites" high]:**

| # | Site (HEAD) | Today | Change |
|---|---|---|---|
| 1 | L39 | `type CanvasImage` | → `CanvasItem` union |
| 2 | L350 | `useState<CanvasImage[]>([])` | → `CanvasItem[]`, rename `canvasItems`/`setCanvasItems` |
| 3 | L430 | `setCanvasImages(filter)` Delete | → `setCanvasItems` |
| 4 | L435 | `canvasImages.map(img=>img.id)` Ctrl+A | → `canvasItems.filter(it=>!it.hidden).map(it=>it.id)` (skip hidden) |
| 5 | L444 | dep `[canvasImages]` | → `[canvasItems]` |
| 6 | L452-453 | `canvasImagesRef` | → `canvasItemsRef` |
| 7 | L463 | `const imgs = canvasImagesRef.current` | → `canvasItemsRef` |
| 8 | L469 | push `{id,url,x,y,width:300}` | → `{kind:"image",...,rotation:0,aspect,aspectLoaded:true,sourcePrompt}` |
| 9 | L473 | `applyAITool(... sourceImg: CanvasImage)` | → narrow to `ImageItem` |
| 10 | L1928, L1946 | `addImageToCanvas(url)` thumbnail | → unchanged call (signature compatible) |
| 11 | L3032 | `canvasImagesRef.current.find` | → `canvasItemsRef` |
| 12 | L3068 | `setCanvasImages(map)` item-drag | → `setCanvasItems` (commit on up per F0.2) |
| 13 | L3080 | `canvasImagesRef.current.filter` marquee | → `canvasItemsRef` + `rectIntersectsItem` (C3) |
| 14 | render loop ~L3156 | `canvasImages.map(img=>...)` | → `canvasItems.map(it=> it.hidden?null: <CanvasItemNode kind-branched/>)` |
| 15 | per-item ✕ delete ~L3175 | `setCanvasImages(filter)` | → `setCanvasItems` |
| 16 | data attr ~L3161 | `data-canvas-img` | → `data-canvas-item`; update `closest()` at L3021 |
| 17 | AI spinner gate ~L3204 | `aiToolLoading === img.id` | → `aiToolLoading?.id === it.id` (C2) |
| 18 | AI toolbar batch ~L3237/3245 | `canvasImages.filter(...).forEach(img=>applyAITool(...,img))` | → `canvasItems.filter(it=>it.kind==="image" && sel).forEach(...)` **narrow before `.url`** |
| 19 | scene/recolor ~L3270/3273/3283/3286 | `canvasImages.find(ci=>ci.id===id).url` | → `.find(...)`, **guard `it?.kind==="image"` before `.url`** (TextItem has no `url` → would be `undefined.url` at runtime) |
| 20 | clear-canvas ~L3331 | `setCanvasImages([])` | → `setCanvasItems([])` (+ `commitHistory()` first, C6) |

> **[R-resolved: "Shift-free-resize images can't be represented" high]** — Image height is *derived* from `aspect`; a free (non-natural) aspect cannot be stored. **Decision: images are ALWAYS aspect-locked.** Drop the promised Shift-to-free-resize for images. Corner-resize keeps natural aspect; Shift is a no-op for images. (Text has no fixed aspect — corner-resize scales `fontSize`; that stays.) Document this in code.

---

## C1 — Core Interaction (tool mode, working pan, space-hand, bottom toolbar, right-click menu)

**Spec items 1(pan)/2/3(partial). Subsystem A. Lowest-risk chunk. Sits on F0.**

### C1.1 — New state & refs (after L360)
```ts
const [canvasTool, setCanvasTool] = useState<"select" | "hand">("select");
const [spaceHeld, setSpaceHeld] = useState(false);
const [contextMenu, setContextMenu] = useState<{ x: number; y: number; id: string } | null>(null);
const [dragging, setDragging] = useState(false);            // gates the C2 side-menu (hide while dragging)
const addImageInputRef = useRef<HTMLInputElement>(null);
// ref mirrors (after L455) — read inside handlers to avoid stale closures (matches existing pattern):
const canvasToolRef = useRef(canvasTool); canvasToolRef.current = canvasTool;
const spaceHeldRef  = useRef(spaceHeld);  spaceHeldRef.current  = spaceHeld;
```
Effective mode at every callsite: `const handMode = canvasToolRef.current === "hand" || spaceHeldRef.current;`

### C1.2 — Pan wiring (the headline fix) **[R-resolved: "Design A premise wrong" high]**

The live cursor at **L3001 is ALREADY** `canvasDragRef.current?.type === "pan" ? "grabbing" : "grab"` — Design A's "always grab" claim was stale. The real gaps are: (a) nothing ever sets `type:"pan"` (the empty-canvas branch starts a `"select"` marquee), and (b) the select-mode cursor wrongly shows `grab`.

- **`onMouseDown` (L3018-3049):**
  - **Image-hit branch (L3024+):** wrap in `if (handMode) { /* fall through to pan */ } else { /* existing select/drag, stopPropagation, return */ }`.
  - **Empty branch (L3040+):** branch on `handMode`. In hand-mode set `canvasDragRef.current = { type:"pan", startMouseX:e.clientX, startMouseY:e.clientY, startOffsetX:canvasOffsetRef.current.x, startOffsetY:canvasOffsetRef.current.y }` and start the **imperative pan** (F0.2: write `contentLayerRef.style.transform` per move, commit `setCanvasOffset` on up). Else, existing marquee.
  - **[R-resolved: "startMouseX dual-unit overload" high]** — `canvasDragRef.startMouseX` is intentionally **dual-unit**: SCREEN px for `pan`/`item`, CANVAS px for `select`. To remove the trap before C5 builds on it, **add explicit `seedCanvasX`/`seedCanvasY` fields to the `select` variant** in B's `CanvasDrag` union (F0.3) and stop overloading `startMouseX` for select. Document the convention in the union type comment.
  - **Set `setDragging(true)`** here (for C2 side-menu hide).
- **`onMouseMove` (L3050-3070):** the `d.type === "pan"` branch (L3063) is **already correct** — but per F0.2 it's replaced by the imperative DOM write; keep `setCanvasOffset` only as the on-up commit.
- **`onMouseUp` / `onMouseLeave` (L3071-3093):** `setDragging(false)`; commit pan offset; existing marquee-commit gated on `type:"select"` is untouched.
- **Cursor (L3001):** rewrite to mode-aware, reading **state** (render body):
  ```ts
  cursor: canvasDragRef.current?.type === "pan" ? "grabbing"
        : (canvasTool === "hand" || spaceHeld) ? "grab"
        : "default",
  ```
  **[R-resolved: "select-mode default removes pan affordance" medium]** — keep `grab` on *empty* canvas even in select-mode (only show `default`/`move`/`pointer` over items), so the surface still signals it's pannable. Implement via the item-hit test in the cursor expression, or a one-time onboarding hint.

- **Marquee threshold [R-resolved: "zoom-dependent threshold" medium]:** change the `rw>5 || rh>5` click-vs-drag test (L3079) to compare in **screen px**: `(rw*zoom)>5 || (rh*zoom)>5`.

### C1.3 — Space-bar temporary hand (separate effect near L444) **[R-resolved: "space swallows composer typing" high]**
The composer is a **contentEditable `HTMLDivElement` (`promptRef`)** — confirmed. `e.preventDefault()` on Space would block typing a space there.
```ts
useEffect(() => {
  const isTyping = () => {
    const el = document.activeElement as HTMLElement | null;
    const tag = el?.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || !!el?.isContentEditable
      || !!promptRef.current?.contains(el);            // explicit composer guard
  };
  const down = (e: KeyboardEvent) => { if (e.code === "Space" && !isTyping()) { e.preventDefault(); setSpaceHeld(true); } };
  const up   = (e: KeyboardEvent) => { if (e.code === "Space") setSpaceHeld(false); };
  const blur = () => setSpaceHeld(false);              // window-blur safety: never stuck in hand-mode
  window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
  return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
}, []);
```
Prefer gating the hand on pointer-over-canvas if Space-stealing app-wide proves annoying in QA; the `isTyping` guard is the minimum.

### C1.4 — Bottom design toolbar (replaces floating zoom bar ~L3321-3336)
Three groups, `zIndex:100`, `bottom:16`. **Drop the `canvasImages.length>0` gate** so tools are reachable on an empty canvas — but **[R-resolved: "toolbar vs empty-state overlap" medium]** when `canvasItems` is empty, **disable** 清空画布/重置视图 (no-ops) and treat the existing 4-card empty-state grid (L3292) as the primary "how to start" with the toolbar's 加图 as the secondary; verify no visual collision at small canvas heights.

- **Tool pill:** 选择(V) / 抓手(空格) / 加图 / T(disabled "即将上线") | 撤销 / 重做 (撤销/重做 wired in C6; render disabled-until-then). `ToolBtn` helper: 32×32, `pillWrap` = `rgba(16,16,26,0.92)` + `1px solid rgba(255,255,255,0.1)` + `borderRadius 8` + `backdropFilter blur(8px)`; active = `rgba(107,78,255,0.22)` bg + `#6B4EFF`; disabled = `opacity .35; cursor:not-allowed`. **No new colors.**
- **Zoom group:** kept from old bar (±0.15 clamp 0.15–4, % readout, 清空画布, 重置视图).
- **全选 pill (bottom-right):** mirrors Ctrl+A. **[R-resolved: "全选 vs Ctrl+A hidden divergence" low]** — both the button AND the keyboard handler must filter `!it.hidden`; add a code comment that they must stay in lockstep.
- **Hidden file input + add-image:** route through a **shared `uploadToFal(file): Promise<string>` helper** (extract from `uploadFile` L518, without its `uploadedImageUrl` side effect) **[R-resolved: "add-image bypasses commit/error parity" + "reuse uploadFile" medium/low]**:
  ```ts
  async function uploadToFal(file: File): Promise<string> {
    const fd = new FormData(); fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    if (!res.ok) throw new Error("upload failed");
    const data = await res.json(); if (!data.url) throw new Error("no url"); return data.url;
  }
  ```
  Add-image handler: `try { const url = await uploadToFal(file); addImageToCanvas(url); } catch { showToast("上传失败"); }` — `addImageToCanvas` already does `commitHistory()` (C6), so add-image is undoable + has error parity.

### C1.5 — Right-click context menu (复制 / 置顶 / 置底 / 删除)

**[R-resolved: "context menu vs C2 side-menu conflict" high]** — Decide ownership: **the right-click context menu is the canonical per-item menu for 复制/置顶/置底/删除; the C2 side menu owns AI tools.** They never offer duplicate actions. While `contextMenu` is open, the C2 side menu must be suppressed (and vice-versa: opening a context menu sets a flag the side menu reads). Add `e.preventDefault()` on **empty-space** right-click too (suppress the native browser menu on a design surface).

- **`onContextMenu`** on the canvas div: `closest('[data-canvas-item]')`; if hit, `preventDefault`, ensure the item is selected (don't disturb a multi-select containing it), store `{x,y,id}` relative to canvas rect. If empty, `preventDefault` + `setContextMenu(null)`.
- **[R-resolved: "menu dismissal race" medium]** — dismiss the menu inside **`onMouseDown`** (before any select/drag logic) when the target is outside the menu, then early-return so the dismissing click does **not** also start a drag/selection. Do **not** rely on `onClick` (right-click doesn't fire it; left-click-to-dismiss would otherwise also mutate selection). Also clear on `onWheel` and at the pan-start.
- **[R-resolved: "menu clipped by overflow:hidden / off-screen" low+medium]** — the canvas div has `overflow:hidden`. Clamp/flip: `x = Math.min(x, vpW - MENU_W - 8)`, `y = Math.min(y, vpH - MENU_H - 8)` (MENU_H ≈ 4 rows × ~36 ≈ 160), flipping up/left near edges — mirroring C2's side-menu clamp.
- **Render** at `zIndex:170` (above scene/recolor 160, below video/detail 200). **[R-resolved: "IIFE recomputes findIndex every render" medium]** — extract the menu into a `memo()`'d `<CanvasContextMenu>` taking `{contextMenu, items}` props so it doesn't re-run `findIndex`/rebuild closures on every root re-render (the `elapsed` `setInterval` re-renders the root every second).
- **Actions:** 复制 = clone with fresh id + (x+24,y+24), append (lands on top); 置顶 = move to array end; 置底 = move to array start (render order = array order, z-order is array order — no per-item zIndex field). 删除 = reuse the per-item-✕ state ops. **Each action calls `commitHistory()` first (C6).**
- **Esc** branch (L436-440) also clears `contextMenu`.

---

## C2 — Per-Image Side Tool Menu + In-Place Loading

**Spec item 1. Subsystem C. Consumes F0.3's `CanvasItem`.**

### C2.1 — `aiToolLoading` → `Record<string,string>` (id→label) **[R-resolved: "shape change leaves batch broken" high]**
Design C's `{id,label}|null` ships a visibly-broken batch (first request resolving clears the overlay for all still-running tiles + re-enables the toolbar mid-flight). **Use a map for both single and batch:**
```ts
const [aiToolLoading, setAiToolLoading] = useState<Record<string, string>>({});  // L355 replace
// set:    setAiToolLoading(m => ({ ...m, [id]: label }));
// clear:  setAiToolLoading(m => { const n = { ...m }; delete n[id]; return n; });
// toolbar disabled gate: Object.keys(aiToolLoading).length > 0
// per-tile overlay gate:  aiToolLoading[it.id]   // label or undefined
```
`applyAITool` (L473) gains a `label` param and sets/deletes per id. Update all gates: L3204 overlay (`aiToolLoading[it.id]`), L3240/L3248 disabled (`Object.keys(aiToolLoading).length>0`).

### C2.2 — `sourcePrompt` carry-through **[R-resolved: "Message has no prompt, thumbnail regenerate grays out" medium]**
The `Message` `result` type (L32 area) has no `prompt`. The common re-add path is the thumbnail click (L1928/L1946). **Decision: carry the prompt** so 重新生成 works for thumbnail-added images:
- Add `prompt?: string` to the `type:"result"` Message and push `finalPrompt` at the generation result site.
- Pass `msg.prompt` at L1928/L1946: `addImageToCanvas(url, msg.prompt)`.
- At the SSE generation result, `addImageToCanvas(u, finalPrompt)`.
- AI-tool results (L479) pass no prompt → 重新生成 correctly grays for derived/merged images.

### C2.3 — The 9-item vertical side menu (replaces top-center toolbar L3229-3263)
- **Visibility:** `canvasSelectedIds.size===1 && !dragging && !selectedVideo && detailSections.length===0 && !contextMenu` (last clause resolves the C1.5 conflict).
- **Position** (sibling of the transformed layer → constant pixel size). Compute once per render (extract into a small memo/helper, not recomputed in a loop):
  ```ts
  const rightX = off.x + (img.x + img.width)*z, leftX = off.x + img.x*z, topY = off.y + img.y*z;
  const MENU_W = 168, GAP = 12, vpW = canvasRef.current?.clientWidth ?? innerWidth, vpH = canvasRef.current?.clientHeight ?? innerHeight;
  const flipLeft = rightX + GAP + MENU_W > vpW;
  const menuX = flipLeft ? leftX - GAP - MENU_W : rightX + GAP;
  let menuY = Math.max(8, topY); const MENU_H = 9*34+8; if (menuY + MENU_H > vpH) menuY = vpH - MENU_H - 8;
  ```
  Render `position:absolute; left:menuX; top:menuY; zIndex:155`. `onClick` → `stopPropagation`.
- **Items / wiring** (spec table; **算力 badges display-only — no quota call**):

  | # | 名称 | 算力 | action | enabled |
  |---|---|---|---|---|
  | 1 | AI抠图 | 5 | `applyAITool("/api/ai-tool/cutout", {imageUrl:img.url}, img, "AI抠图")` | ✅ |
  | 2 | 裁剪 | — | client crop (unbuilt) | 🔒 |
  | 3 | 局部重绘 | 10 | inpaint (no backend) | 🔒 |
  | 4 | 智能延展 | 10 | outpaint (no backend) | 🔒 |
  | 5 | 无损放大 | 10 | `applyAITool("/api/ai-tool/upscale", {imageUrl:img.url}, img, "无损放大")` | ✅ |
  | 6 | 图片翻译 | 5 | translate (no backend) | 🔒 |
  | 7 | AI超清 | 5 | enhance — see C2.4 | ⚠️ gated on backend |
  | 8 | 图文分离 | 10 | (no backend) | 🔒 |
  | 9 | 重新生成 | 30 | `regenerateCanvasImage(img)` (C2.5) | enabled iff `img.sourcePrompt` |

  Keep 换色/换背景 as menu rows 10/11 that re-trigger the **existing** scene/recolor inline inputs (L3266-3289 unchanged). Gray rows: `opacity:.4; cursor:not-allowed; title="即将上线"`; 重新生成 gray case `title="无原始提示词,无法重新生成"`.

### C2.4 — AI超清 (mode=enhance) **[R-resolved: "mode=enhance is a silent no-op duplicate" high + medium]**
Confirmed: `/api/ai-tool/upscale` destructures `{ imageUrl }` only; `upscale_factor:4` hardcoded — any `mode` is **silently dropped**, so AI超清 ≡ 无损放大 (a user-facing lie + doubled cost). **Do NOT ship the no-op duplicate.** Two acceptable paths, pick at build:
- **(B, recommended)** — extend the route **in the same PR**: accept `{ imageUrl, mode?: "upscale"|"enhance" }`, branch the fal model/factor (e.g. enhance → a clarity/ESRGAN model or `upscale_factor:2`), register stays under `/api/ai-tool` (already in PROTECTED_PREFIXES per F0.1). Client sends `{ imageUrl, mode:"enhance" }`.
- **(fallback)** — **hide/disable** AI超清 (gray "即将上线") until the route differs. Never present two identically-behaving paid buttons.

### C2.5 — `regenerateCanvasImage` (item 9) **[R-resolved: 3× findings — stale orchestration, imageQuality=high P0, no per-button guard]**
Cannot reuse `applyAITool` (reads `data.url`; generate-stream emits SSE `imageUrls`). Cannot reuse `handleGenerateWithPrompt` (sources `imageUrl` from global `uploadedImageUrl`, pushes chat loading). New focused helper:
```ts
const orchestrationRef = useRef(orchestration); orchestrationRef.current = orchestration;  // mirror, fixes stale closure
const regenerateCanvasImage = useCallback(async (img: ImageItem) => {
  if (!img.sourcePrompt) return;
  if (aiToolLoading[img.id]) return;                       // per-button re-click guard
  setAiToolLoading(m => ({ ...m, [img.id]: "重新生成" }));
  try {
    const res = await fetch("/api/generate-stream", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: img.sourcePrompt,
        ratio: orchestrationRef.current.effectiveRatio,   // ref, not stale closure
        numImages: 1,
        imageQuality: "medium",                           // P0: force medium, NOT page's "high" default
      }),
    });
    // ... parse SSE; on {event:"result", imageUrls:[u]} → addImageToCanvas(u, img.sourcePrompt); on error → showToast
  } catch { showToast("重新生成失败"); }
  finally { setAiToolLoading(m => { const n={...m}; delete n[img.id]; return n; }); }
}, [addImageToCanvas]);
```
`img.sourcePrompt` is `finalPrompt` (already LLM-expanded/moderated) — re-sending is safe.

### C2.6 — In-place loading overlay (replaces L3204-3208) **[R-resolved: brand-lock dots; backdrop-filter perf; result-lands-elsewhere UX]**
```tsx
{aiToolLoading[it.id] && (
  <div style={{ position:"absolute", inset:0, background:"rgba(13,13,26,0.55)", borderRadius:"inherit",
                display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:10 }}>
    {/* NO backdrop-filter — flat fill only (perf; the blur was redundant) */}
    <div style={{ display:"flex", gap:6 }}>
      <span style={dot(1)} /><span style={dot(0.6)} /><span style={dot(0.3)} />
    </div>
    <span style={{ fontSize:12, fontWeight:600, color:"#fff", fontFamily:"'Noto Sans SC', sans-serif", textShadow:"0 1px 4px rgba(0,0,0,0.6)" }}>
      {aiToolLoading[it.id]}中...
    </span>
  </div>
)}
```
- **[R-resolved: brand-lock]** dots are the **single locked `#6B4EFF` at 100%/60%/30% opacity** — NOT new hex `#8B6FFF`/`#B8A4FF`. `dot(op)` returns `{width:9,height:9,borderRadius:"50%",background:"#6B4EFF",opacity:op,animation:"canvasDot 1s ease-in-out infinite"}` with staggered `animation-delay` 0/0.15/0.3s.
- **[R-resolved: backdrop-filter perf]** drop `backdropFilter` (live-resample under a transformed layer is a hot path; user can still pan during a run). Cap animation to the active tile; for batch, non-focused tiles get a *static* dim.
- **`@keyframes canvasDot`** added to the **inline `<style>` at L3497** (confirmed location). Pure scale/opacity, brand-safe. **Do NOT retire `@keyframes spin`** — still referenced at L3206 area (which C2 replaces) but grep first to confirm no other users. **[R-resolved: "keyframe scope" low]**
- **[R-resolved: "overlay points at source but result lands elsewhere" medium]** — `applyAITool` *appends* a result tile; the source is unchanged. To avoid the confusing "spinner on original, second image silently appears" UX, on completion **select the new result tile** (so the user's eye follows) and toast `"「label」完成"`. Document the append-not-replace semantics; do not imply in-place transformation in copy.

### C2.7 — Multi-select batch bar (size≥2) **[R-resolved: "batch fan-out cost spike" medium]**
Keep cutout/upscale batch, but **cap concurrency** (queue, max 3–4 in flight) and **confirm above N** (e.g. >8 selected). With one-click 全选 + 50 images, an unthrottled `forEach` fires 50 concurrent paid aura-sr jobs. Each call passes the `label` param and sets/deletes its own id in the loading map.

---

## C3 — Rotation + 8-Point Transform Handles

**Spec item 8. Subsystem B (B.3/B.4). B owns the handlers.**

### C3.1 — Render transform (per-item wrapper, in `CanvasItemNode`)
```tsx
style={{
  position:"absolute", left:it.x, top:it.y, width:it.width,
  height: it.kind === "text" ? undefined : it.width * it.aspect,   // explicit → box == content → center-pivot correct
  transform: it.rotation ? `rotate(${it.rotation}deg)` : undefined, // omit when 0 (no needless layer)
  transformOrigin: "center center",
  zIndex: isSelected ? 10 : 1, /* ... selection ring boxShadow #6B4EFF ... */
}}
```
`will-change:transform` added only during active drag (F0.2). Handles are children of this rotated wrapper → they ride rotation for free.

### C3.2 — 8 handles + rotation handle (replaces single BR handle L3184-3201)
- 8 squares at local fractions (nw/n/ne/e/se/s/sw/w), 12px, `#6B4EFF` border `#fff`. Rotation handle: 9th node below `s` at offset `+28/zoom`.
- **[R-resolved: "handles detached / pivot wrong pre-load" high]** — F0.3 captures `aspect` at ADD time, so `aspectLoaded` is true on first paint for added/probed images. **Still gate handles on `it.aspectLoaded`** (hide the 8-pt + rotate handles, or disable resize math) for the rare `onerror` fallback case; never let resize read a stale 0.75.
- **Resize math** (un-rotate mouse about the **fixed opposite anchor**, not center): per B.4.2. `MIN_SIZE=40` canvas-px. Corner = aspect-locked for images (Shift is a no-op for images per F0.3 decision); text corner scales `fontSize`. Edge n/s disabled for text.
- **Rotate math** (B.4.4): `deg = start.rotation + (atan2(M−C) − atan2(grab−C))·180/π`; Shift snaps to 15°. Normalize to [0,360).
- **All handle drags use window-level pointer listeners + imperative DOM writes** (F0.2), committing one `setCanvasItems` on up.

### C3.3 — Hit-testing under rotation
- **Clicks:** DOM `closest('[data-canvas-item]')` is rotation-correct (browser rotates the hit-area) — and now the wrapper box matches the image (F0.3 fixed the height mismatch). No JS hit-test change for clicks.
- **Marquee (replaces L3080-3083 `width*0.75`):** `rectIntersectsItem(R, it)` — fast AABB path when `rotation%360===0`, else SAT/OBB (4 axes). Runs only on mouseUp. This is the precise fix for the selection bug.
- `hitTest(it, M)` (inverse-rotate point about center) available for future JS picking.

---

## C4 — Group Bounding Box + Alignment + 合并图层

**Spec item 7. Subsystem B (B.5/B.7) + Subsystem C (C4 geometry) → Subsystem D (export engine).**

### C4.1 — Group bbox + transforms (B.5)
- `groupAABB(items, ids)` = union of each member's `worldAABB` (axis-aligned, group rotation 0). Render single outer frame + 8 handles + rotate handle when `size≥2`.
- **Move:** translation-invariant — add (dx,dy) to all selected `x/y` (imperative during drag, one commit on up; only map over selected ids, return `prev` identity for untouched → memo bails). **[R-resolved: per-mousemove group cost]**
- **Scale:** **uniform only** (corner, locked aspect) about the opposite group corner — non-uniform scale of rotated members needs shear our model lacks. Edge handles uniform-scale or disabled for groups.
- **Rotate:** exact — rotate each member's center about group center by Δ, add Δ to member `rotation`.

### C4.2 — Alignment toolbar (top-center, `size≥2`)
`alignSelection(items, ids, mode)` over each member's `worldAABB` (correct for rotated members; translation moves AABB rigidly). 6 modes: left/right/hcenter/top/bottom/vcenter, targets from `groupAABB`. `commitHistory()` before. Button row: 合并图层 / 左对齐 / 右对齐 / 水平居中 / 顶对齐 / 底对齐 / 垂直居中.

### C4.3 — 合并图层 (geometry → server engine) **[R-resolved: "merge reads width*0.75/DOM aspect" + "two merge engines" + client-canvas OOM]**
- Consumes `item.aspect`/`item.rotation`/`item.hidden` from F0.3 — **remove the `width*0.75` reference and the live-`<img>` DOM-read fallback.**
- **Single engine: server `/api/export` (mode adapted) — delete the client-canvas merge path entirely** (Design C's fallback is taint-prone and strictly worse; D's analysis is binding across C4 and C7).
- Geometry contract per layer (canvas-space, bbox-relative): `{ url, x:item.x−minX, y:item.y−minY, w:item.width, h:item.width*aspect, rotation }`, plus `outW=round(maxX−minX)`, `outH=round(maxY−minY)` from rotated AABBs. Draw in **array order** (back→front), skip `hidden`.
- **[R-resolved: client/server OOM + pixel ceiling]** — clamp output: cap longest side (e.g. 8192px) and total area; downscale layers to display size before composite (a stack of 4× images is easily 320MB+ — exceeds browser canvas caps and Vercel 1GB). Server sharp must bound total pixels.
- Result: replace selected items with one new image item at `(minX,minY)`, `width=outW`, `sourcePrompt:undefined` (so 重新生成 grays). `commitHistory()` before the swap.

---

## C5 — Text Tool

**Spec item 3(文字). The `CanvasItem` model already landed (F0.3); C5 adds the text *feature*.**

- **Add text:** T tool → click canvas drops a `TextItem` at click point (default `fontSize`, brand-safe `color`, `width` default). `commitHistory()` before push.
- **Edit:** double-click → overlay a positioned `<textarea>`/contentEditable at the item's screen rect (canvas→screen via `off + item*zoom`), sync `text` on input, blur to commit. `commitHistory()` on edit-start; revert snapshot on blur if unchanged (one snapshot per session). Edit field counts as a typing target (space-hand + Delete guards already handle `INPUT/TEXTAREA/contentEditable`).
- **Move/resize/rotate:** reuse C3 handles. Edge e/w changes `width` (rewrap, via `textHeight`); corner scales `fontSize`; n/s disabled.
- **AI tools / merge / export:** text items are excluded (no `url`) — the F0.3 `.kind==="image"` narrows already guard `.url` reads. Export of text deferred (needs server SVG rasterization).

---

## C6 — Undo / Redo

**Spec item (架构). Subsystem D (D1). Layers on B's handlers; uses `canvasItemsRef`.**

### C6.1 — Model
```ts
const [past, setPast] = useState<CanvasItem[][]>([]);
const [future, setFuture] = useState<CanvasItem[][]>([]);
const HISTORY_CAP = 50;
const pastRef = useRef(past); pastRef.current = past;
const futureRef = useRef(future); futureRef.current = future;
```
Snapshot = `canvasItemsRef.current.map(it => ({ ...it }))` (flat record → shallow spread is deep enough). **Do not** snapshot viewport/selection.

**[R-resolved: "50 snapshots × long sourcePrompt strings" low]** — strip `sourcePrompt` from snapshots (store it in a side `Map<id,prompt>` that history doesn't clone) OR snapshot only geometry fields and reapply prompts on restore. History needs geometry, not the prompt payload.

### C6.2 — `commitHistory()` — snapshot BEFORE mutate
```ts
const commitHistory = useCallback(() => {
  setPast(p => { const n = [...p, canvasItemsRef.current.map(it => ({ ...it }))]; return n.length > HISTORY_CAP ? n.slice(-HISTORY_CAP) : n; });
  setFuture([]);
}, []);
```

### C6.3 — undo/redo — TOP-LEVEL setStates, never nested **[R-resolved: "setState inside updater / StrictMode double-fire" high]**
```ts
const undo = useCallback(() => {
  const prev = pastRef.current.at(-1); if (!prev) return;
  setFuture(f => [canvasItemsRef.current.map(it => ({ ...it })), ...f].slice(0, HISTORY_CAP));
  setPast(p => p.slice(0, -1));
  setCanvasItems(prev);
  setCanvasSelectedIds(new Set());        // ids may no longer exist
}, []);
// redo() symmetric, reading futureRef.current[0].
```

### C6.4 — Which handlers commit (operation-END only, never per-mousemove)
add(1) / addText(2) / delete-key(3) / delete-✕(4) / move-END(5) / resize-END(6) / rotate-END(7) / reorder(8) / text-edit(9) / merge(10) / align(11) / 清空画布(12).

**[R-resolved: "revert-if-no-op pops wrong snapshot" high]** — Do **not** rely on stack position for the move/resize/rotate "click without drag" revert. Use a **dedicated pending-gesture slot**: `gestureSnapshotRef = useRef<CanvasItem[]|null>(null)`. At gesture start, store the snapshot in the ref (do **not** push to `past` yet). On the first move past threshold, push it to `past` once (set a `gestureMoved` flag). On up, if not moved, drop the ref without touching `past`. This prevents an async add (which commits independently) from interleaving and corrupting the stack.

**[R-resolved: "onLoad must not commit" — moot]** — F0.3 removed the canvas `<img onLoad>` state-write entirely, so no spurious undo entry can occur.

### C6.5 — Keyboard + buttons
Extend the existing effect (L424-444): `meta+z` (not shift) → undo; `meta+shift+z` or `meta+y` → redo. The `activeElement` body/DIV guard already prevents firing while editing. Deps stay `[]`-stable (handlers read refs). Bottom-bar 撤销/重做 buttons: `disabled={past.length===0}` / `disabled={future.length===0}`.

---

## C7 — Export Settings Panel + `/api/export`

**Spec item 9. Subsystem D (D2). Engine decision: BACKEND sharp — binding.**

### C7.1 — Engine: new `/api/export` (server sharp), no client compositing **[R-resolved: CORS taint, engine singularity]**
fal CDN images taint a client `<canvas>`; `/api/download` already proves server-side `fetch → arrayBuffer → sharp` is the CORS-free precedent (CORS is browser-only). Build `/api/export` as its sibling.

**[R-resolved: "duplicates /api/download" medium — reuse mandate]** — extract the shared encode/format logic into `src/lib/image-export.ts` (`encodeBuffer(buf, format, quality)`) and have **both** `/api/download` and `/api/export` call it.

**Route** (`src/app/api/export/route.ts`, NEW; **add `/api/export` to `PROTECTED_PREFIXES` per F0.1**):
```ts
export const maxDuration = 60;
// request: { mode:"stitch"|"zip"; format:"png"|"jpg"|"webp"; quality?; watermark:boolean;
//           images:{url; name?}[]; gap?; background? }
// response: binary (image/* for stitch, application/zip for zip); errors as NextResponse.json
```
- **[R-resolved: SSRF]** validate every `images[].url` with `isAllowedImageHost` (F0.1) before fetch; reject otherwise.
- **[R-resolved: 60s cap + OOM]** — **Do NOT present 60s as comfortable.** Vercel Hobby silently truncates at 60s regardless of declared `maxDuration`; 20× 4000px PNGs decoded to raw bitmaps = ~1.28GB > 1GB function memory → OOM-kill before timeout. Mitigations (all required): (a) process images **sequentially** (or batches of 2–3) into the sharp pipeline, not `Promise.all`-decode-all; (b) **downscale each source to its on-canvas display size** before compositing; (c) hard cap: stitch ≤ ~8 images, reject above with a clear toast; (d) bound total output pixels. If realistic decks exceed this, make export **async (job + poll)** mirroring the existing `/api/video-status` pattern — flag as the fallback if QA hits the cap.
- **[R-resolved: all-or-nothing fetch + transparent-PNG fill]** — decide skip-failed-vs-abort and surface which images failed; expose the `background` fill choice for transparent cutouts exported to JPG (dark `#0d0d1a` vs white) rather than silently flattening.

### C7.2 — 导出设置 panel (upgrades `showDownloadModal`)
Reuse `downloadFormat`/`downloadQuality` (already the exact 3 formats). Add `showExportPanel`, `exportMode:"stitch"|"zip"`, `exportWatermark:boolean`, `exportScope:"all"|"selected"`. Panel sections: 图片格式 (segmented) / 质量 (slider, hidden for PNG) / 导出内容 (stitch|zip, 全部|仅选中) / 导出选项 (普通带水印·免费 | 无水印 VIP). Brand-locked styling.

### C7.3 — `executeExport()` (variant of `executeDownload`)
Filter to `kind==="image" && !hidden`, scope all|selected; POST to `/api/export`; branch error on `content-type` (`application/json` = error); blob → `<a download>` (reuse the existing pattern). Keep `executeDownload`/detail-page path untouched.

**[R-resolved: "export button routes by canvasItems.some, ignores visible surface" medium]** — route the top-right 导出图片 by the **active surface**, not merely non-empty canvas:
```ts
const onTopRightExport = () => {
  if (detailSections.length > 0 || selectedVideo) { setPendingDownload("single"); setShowDownloadModal(true); }  // legacy
  else if (canvasItems.some(it => it.kind==="image" && !it.hidden)) setShowExportPanel(true);
  else { setPendingDownload("single"); setShowDownloadModal(true); }
};
```
**[R-resolved: "export panel z-index vs overlays" medium]** — panel at `zIndex:250` is fine *because* it only opens when the canvas is the active surface (the routing above guarantees no detail/video overlay is up). Toast stays 400.

### C7.4 — VIP / watermark gating **[R-resolved: brand-lock gold pill]**
Display-only, always-allow (no real user-tier system; consistent with 算力-display-only). 无水印 always selectable → sends `watermark:false`. **The `[VIP]` badge renders in the locked `#6B4EFF`, NOT gold** (gold is not in the locked palette; brand-lock forbids new colors). Tooltip `"会员功能 · 当前体验版可用"`. Leave a one-line `if (!exportWatermark && !user.isVip)` seam for a future tier system.

Watermark drawn **server-side** via sharp `composite` (corner lockup, white text `#FFFFFF` @ ~55% + dark `#0d0d1a` stroke — both locked-palette). Stitch: watermark the final long image once; zip: per image.

### C7.5 — Zip dependency
**Recommend a hand-rolled store-mode ZIP writer (zero new deps)** — images are already compressed; store (no deflate) is correct and faster. Fallback if a dep is approved: `archiver` with `level:0`. **Flag the dependency question to Winston** (spec lists "需确认可加依赖").

---

## C8 — Persistence + Layer Panel + Top-Right Bar + Console Collapse Polish

**Spec items 4(layers)/5/6 + Subsystem D (D3 persistence).**

### C8.1 — Persistence **[R-resolved: 5 high/medium findings — shared row/RLS, stale-loading rehydrate, mobile remount, per-frame write jank, viewport clobber]**

The live `supabase.ts` uses `CONV_ID="admin"` (single shared row, public anon key) and persists only `messages/selected_image/selected_video`. Canvas is in-memory, wiped on reload.

- **[R-resolved: shared-row / RLS — HIGH BLOCKER]** — `CONV_ID="admin"` means every user reads/writes the same row; two tabs clobber. Adding `canvas jsonb` (with `sourcePrompt` = user's commercial brief + full fal-URL generation history) to a **public-anon-key, single-shared, possibly-anon-readable** row expands a sensitive surface. **This is a blocker for the Supabase persistence story.** Decision: **scope canvas persistence to localStorage-only (per-device)** for v1, and **do not add the Supabase `canvas` column** until (a) the row is keyed per authenticated user/session AND (b) RLS policies are confirmed on `conversations`. Flag both to Winston. localStorage-only fully delivers "canvas survives reload" without the cross-user/RLS exposure.
- **[R-resolved: mobile remount destroys state — HIGH]** — `isMobile` (`useIsMobile`, live <768px resize listener) unmounts the entire canvas block (L2991 `{!isMobile && ...}`). On a desktop→mobile resize, all canvas state + history wipe, and a save during the unmounted window could overwrite the populated canvas with empty. **Guard all persistence reads/writes on `!isMobile`**; never let a load overwrite a populated canvas with a mobile-saved empty one. Also: mobile thumbnail clicks (L1928/L1946) call `setMobileModalImage` and **never** `addImageToCanvas` — document that canvas features are unreachable on mobile and resizing across 768px is a destructive remount (ideally lift canvas state above the `!isMobile` conditional in a follow-up).
- **[R-resolved: stale-loading rehydrate — HIGH]** — persisted `messages` carry `{type:"loading"}` entries; on reload/crash/resize they rehydrate as frozen spinners with no driving fetch. **Sanitize on mount** (both the lazy `useState` initializer and any Supabase load): convert `{type:"loading"}` → an error/"已中断" state before `setMessages`. **Exclude in-flight loading messages from being persisted** (filter in the save). This is a prerequisite since C8 increases save frequency.
- **[R-resolved: per-frame localStorage jank — HIGH/MEDIUM]** — do **not** add high-frequency `canvasOffset`/`canvasZoom` to a synchronous-localStorage effect. **Persist canvas only on gesture END** (pointerup / wheel-settle), and throttle the localStorage write to a trailing-edge ~500ms timer on `requestIdleCallback`, serialized off the render-triggered effect. Since F0.2 already commits offset/zoom/items to state only on gesture end, the save naturally fires on settle, not per frame.
- **What persists (localStorage):** `canvasItems` (geometry + url + text + rotation + hidden + aspect + sourcePrompt) + `canvasOffset` + `canvasZoom`. **Not persisted:** selection, history, rubberBand, aiToolLoading.
- **Rehydrate:** restore items/offset/zoom on mount (guarded `!isMobile`); items come back with `aspect`/`aspectLoaded` set (no recompute).

### C8.2 — Layer panel (spec item 4)
Slide-out panel; reverse-ordered `canvasItems` (top layer first); rows = thumbnail/text label; click-select, drag-reorder (array splice + `commitHistory`), visibility toggle (`hidden?`). Selecting/aligning/export all skip `hidden` (already wired). 全选 + Ctrl+A both filter `!hidden` (lockstep).

### C8.3 — Top-right bar (spec item 5)
Float [队列任务][邀请好友领算力][导出图片] above the canvas → existing actions (`setShowQueuePanel` / invite link / `onTopRightExport` from C7.3). Keep the left-panel-header duplicates for now; de-dupe later.

### C8.4 — Console collapse/expand re-skin (spec item 6 — re-skin only, no state machine change)
Reuse `leftPanelCollapsed` (L339), width `0↔420` (L1393). Replace the header ▼「收起」(L1428) with a sidebar-collapse icon + tooltip「收起创作栏」; replace the left-edge「›」strip (L1362-1388) with a rounded floating square at canvas top-left + tooltip「展开对话栏」. Add a lightweight dark rounded tooltip. (Optional: project-name + short ID header — non-core, finishing touch.)

---

## Build Order Reconciliation (resolves the cross-design merge conflict) **[R-resolved: "stale line numbers, no merge order, no canvasDragRef owner" high]**

Original spec order was C1=A, C2=side-menu, C3=B-handles, C4=groups, C5=text-model, C6=undo, C7=export, C8=finish. The reviews show C2/C6/C7 would write against `canvasImages` before B's rename, and three subsystems rewrite the same handlers. **Adjusted hard order:**

```
F0  (security+perf+model foundations)  ← BLOCKER, before any canvas code
  F0.1 middleware/SSRF · F0.2 memo+imperative-drag+window-listeners · F0.3 CanvasItem rename+geometry helpers
C1  Subsystem A — tool mode, pan, space-hand, bottom bar, context menu   (B owns canvasDragRef/CanvasDrag from F0.3)
C2  Subsystem C — side menu, in-place loading, regenerate, (+upscale route extend)
C3  Subsystem B — rotation + 8-pt handles + OBB marquee
C4  Subsystem B+C — group bbox, alignment, merge(→server export)
C5  text feature (model already landed in F0.3)
C6  Subsystem D — undo/redo
C7  Subsystem D — export panel + /api/export
C8  persistence (localStorage-only v1) + layer panel + top-right bar + console re-skin
```
- **One owner:** Subsystem B owns `CanvasDrag` + the three mouse handlers. C1 wires pan into B's `pan` variant; C2 sets `dragging`; C6 snapshots via the gesture-slot ref. The legacy `{itemId}` shape is gone after F0.3.
- **Re-verify every line number against HEAD before each chunk** — the file is 3511 lines and shifts with each edit; use symbol/`data-*` anchors as the durable references.
- `npx tsc --noEmit` + browser smoke after every chunk (matches spec's cadence).

---

## (a) Risks & Open Decisions

1. **RLS / shared-row (BLOCKER for Supabase persistence).** `CONV_ID="admin"` + public anon key + (unconfirmed) anon-readability. Decision needed from Winston: keep canvas persistence **localStorage-only** (recommended for v1) or first key the row per-user + confirm RLS. Do **not** add the `canvas jsonb` column until resolved.
2. **Vercel 60s silent cap vs export.** Large/4×-heavy decks will OOM or truncate. Open decision: synchronous export with hard caps (≤8 stitch, downscale-to-display) vs async job+poll. Also revisit the existing >60s `maxDuration` routes (CLAUDE.md P0).
3. **AI超清 backend.** Ship the `/api/ai-tool/upscale` `mode` extension in the C2 PR, or hide AI超清 until it differs. No no-op duplicate.
4. **Zip dependency.** Hand-rolled store-mode writer (zero deps, recommended) vs `archiver`. Needs Winston's dep sign-off.
5. **Mobile.** Canvas is desktop-only and the <768px remount is destructive. v1 documents this + guards persistence on `!isMobile`; lifting canvas state above the conditional is a follow-up.
6. **Perf ceiling unproven at scale.** F0.2 (memo + imperative drag + window listeners) is designed for "many items" but must be smoke-tested with 30–50 large/upscaled images before C3/C4 group transforms ship.
7. **Brand-lock items resolved** (no gold pill, no new dot hex) — but any future new hex needs brand-owner sign-off.

## (b) Suggested Commit / PR Breakdown

All on a new branch (e.g. `feat/canvas-redesign`), each PR `tsc`-clean + browser-smoked + through the Code-Reviewer gate before merge.

| PR | Scope | Key gate |
|---|---|---|
| **PR-0 — security+perf+model foundation** | F0.1 middleware/SSRF allowlist + `src/lib/url-allowlist.ts`; F0.2 `CanvasItemNode` memo + imperative-drag refs + window pointer listeners + content-layer ref; F0.3 `CanvasItem` union rename + geometry helpers + add-time aspect capture + stale-loading sanitizer | `/security-review` mandatory; no behavior change at rotation 0 |
| **PR-1 — C1 core interaction** | tool mode, pan fix, space-hand, bottom toolbar + 全选, context menu (memoized, clamped) | pan/marquee/space smoke |
| **PR-2 — C2 side menu** | `aiToolLoading` map, side menu, in-place loading (locked-palette dots), `regenerateCanvasImage` (medium quality), batch concurrency cap **+ upscale `mode` route extension** | cost/auth review (routes now reachable) |
| **PR-3 — C3 rotation + handles** | 8-pt + rotate handles, OBB marquee, aspect-load gating | rotation + selection correctness |
| **PR-4 — C4 groups + align + merge** | group bbox/move/scale/rotate, alignment, 合并图层 via `/api/export` | merge output-size clamp |
| **PR-5 — C5 text tool** | text add/edit/move/resize, exclusions from AI/export | text wrapping + edit-guard |
| **PR-6 — C6 undo/redo** | history stack, gesture-slot revert, top-level undo/redo, keyboard + buttons | StrictMode double-fire check |
| **PR-7 — C7 export** | `/api/export` (sequential decode, caps, watermark, store-zip), `src/lib/image-export.ts` shared encode, panel, surface-aware routing | SSRF + 60s/OOM review |
| **PR-8 — C8 finish** | localStorage persistence (mobile-guarded, gesture-end throttled), layer panel, top-right bar, console re-skin | mobile-remount + reload smoke |

---

**Files touched across the plan (absolute):**
- `/Users/ljp/Desktop/engeni/engintel/src/app/agent/inspiration/page.tsx` (all chunks)
- `/Users/ljp/Desktop/engeni/engintel/src/middleware.ts` (F0.1 — add `/api/ai-tool`, `/api/download`, `/api/export`)
- `/Users/ljp/Desktop/engeni/engintel/src/lib/supabase.ts` (C8 — **only if** Supabase persistence is approved; v1 is localStorage-only)
- `/Users/ljp/Desktop/engeni/engintel/src/app/api/ai-tool/upscale/route.ts` (C2 — `mode` param)
- `/Users/ljp/Desktop/engeni/engintel/src/app/api/export/route.ts` (C7 — NEW)
- `/Users/ljp/Desktop/engeni/engintel/src/lib/url-allowlist.ts` (F0.1 — NEW, shared SSRF guard)
- `/Users/ljp/Desktop/engeni/engintel/src/lib/image-export.ts` (C7 — NEW, shared sharp encode, also refactor `/api/download` to use it)
