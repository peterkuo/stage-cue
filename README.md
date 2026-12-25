# Stage Cue

A full-screen, high-contrast speech timer cue light for phones, tablets, and desktops. Built for talks, presentations, debates, and rehearsals — place your device horizontally below the stage and read pace from across the room at a glance.

Live site: [https://peterkuo.github.io/stage-cue/](https://peterkuo.github.io/stage-cue/) · More tools: [webApps directory](https://peterkuo.github.io/webApps/)

## Features

- **Three-stage signal lamp**: Full-screen **Green** (on pace) → **Amber** (wrap up) → **Red** (time limit / overtime `+MM:SS` with optional gentle pulse). Distinct geometric lamp icons (circle, triangle, square) improve readability for color vision differences.
- **Zero-jitter tabular numerals**: Large responsive readout scaled for both portrait phones and landscape tablets.
- **Custom thresholds & quick presets**: 1m, 3m, 5m, 7m, 10m, 15m, 20m, 30m presets plus exact `MM:SS` inputs for total, amber remaining, and red remaining thresholds.
- **Optional gentle chime**: Synthesized Web Audio bell on amber and red crossings with a test button. Off by default. Never uses silent/keep-alive audio.
- **Screen Lock & Wake Lock**: Lock button prevents accidental bumps on stage (hold 0.8s or press `Shift+L` to unlock). Uses the standard Screen Wake Lock API only while running.
- **Undo on reset**: Resetting an active or paused session offers a 5-second Undo toast.
- **Shareable setup links**: Share button inside **?** creates a fragment link (e.g. `#t=300&y=60&r=0`). External links apply without overwriting your saved default.
- **18 languages & RTL support**: Automatic detection (browser primary language, falling back to English) plus manual switching with Arabic RTL layout.
- **100% offline & zero tracking of timer data**: No external runtime dependencies, no login, no uploads.

## Keyboard shortcuts

- `Space`: Start / Pause / Resume
- `R`: Reset (with Undo toast)
- `L`: Lock screen (`Shift+L` to unlock)
- `F`: Toggle fullscreen (when supported)
- `?`: Open Help
- `Ctrl+S` / `⌘S`: Save standalone offline HTML

## Page views and privacy

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/stage-cue/`. The request uses a fixed title and a random cache buster, excluding URL parameters, fragments, timer settings, and actions. Local previews, offline launches, and downloaded HTML files skip counting.

All settings and active timer state are stored only in your browser's `localStorage`.

## Updates and offline use

Browser tabs check for a new release when opened or reloaded. An installed Home Screen app keeps a separate copy and updates only when you press **? → Check for updates and install**. Both modes work offline after loading once online.

To keep a fixed copy, press `Ctrl+S`, `⌘S`, or **? → Download offline HTML**. The saved file never updates itself even when online.

- **iPhone / iPad (Safari)**: Share → Add to Home Screen → Add. You can add multiple independent copies if you need separate setups.
- **Android (Chrome)**: Menu `⋮` → Install or Add to Home screen. Multiple shortcuts usually share the same saved settings.

## Limitations

- Silent mode, Do Not Disturb, or backgrounding can mute the optional chime. Visual lights remain primary.
- Screen Wake Lock depends on browser support, battery saver settings, and manual device locking.
- Timer timing anchors to `Date.now()` so background throttling never causes drift, though OS suspension stops visual updates until the page returns to the foreground.

## Version history

Open **?** and expand **Version history** while online to open or download archived older releases with isolated storage. No earlier versions exist for the initial `v001 · Beta` release.

## Development

Requires Node.js 22.15+ (or 24+) and Git.

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

When publishing with the sibling `webapp-kit` tools:

```sh
node ../webapp-kit/tools/stability-lint.mjs stage-cue
node ../webapp-kit/tools/stability-smoke.mjs stage-cue
```

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
