## Connection Diagram

![Bootup and Core Animation Connection](assets/image.png)

Here's the core structure of how they connect:

---

## Three mechanisms link Bootup → App → Core

### 1. Custom Window Events (the primary signal)
`Bootup.tsx` dispatches events onto `window`; `App.tsx` listens for them in a `useEffect`:

| Event dispatched from `Bootup.tsx` | App listener response |
|---|---|
| `foundation-preloader-reveal` | `setBootPhase("revealed")` |
| `foundation-preloader-done` | (Bootup unmounts itself) |
| `foundation-preloader-sleep` | `setBootPhase("sleeping")` |

`Bootup.tsx` never imports from `App.tsx` — it only yells into `window`. `App.tsx` never calls into `Bootup.tsx` — it only listens. Pure pub/sub decoupling.

### 2. React State → CSS class → visibility
`bootPhase` state in `App.tsx` gets stamped as a class on the shell div (`boot-waiting` / `boot-revealed` / `boot-sleeping`). That class controls whether the main app shell (and eventually `<CoreView />`) is visible to the user.

### 3. CSS Variables (spatial handoff)
Inside `beginReveal()`, `Bootup.tsx` writes `--foundation-core-x` and `--foundation-core-y` onto `document.documentElement`. This tells `Core.tsx` where in 2D screen space the 3D "core" object sat at the end of the boot animation, so the orbital camera can begin from that exact position — creating the illusion of visual continuity.

---

**The key insight:** `Core.tsx` doesn't mount *because of* the bootup — it mounts when the user clicks the Core section button. The bootup's job is purely to gate the shell's visibility via `bootPhase`. Once `"revealed"`, the user can navigate freely and `<CoreView />` mounts on demand with its own camera entry animation anchored by those CSS vars.

---

## Current application note

The **Settings → About ME** page is independent from this boot/Core lifecycle. It loads creator metadata, live GitHub contribution statistics, and the read-only developer changelog after the shell is revealed. It does not dispatch boot events, alter `bootPhase`, or interact with user Version Control snapshots.
