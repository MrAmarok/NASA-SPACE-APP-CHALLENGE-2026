# OrVitals pitch

Seven slides, including title and introduction, for the NASA Space Apps project demonstration. The English deck stands on its own without narration. Speaker notes support a roughly three-minute presentation. The 30-second limit applies to the video option; this submission uses slides.

Run from this directory:

```bash
bun install --frozen-lockfile
bun run dev
bun run build
```

Use arrow keys to navigate. Slide 3 switches between health and habitat illustrations. Slide 4 demonstrates sensor disconnect and recovery. These controls are illustrative and do not connect to the application. Slide 6 plots the checked-in synthetic ML fixture. Every slide is complete without additional reveal clicks.

Motion takes inspiration from `/home/tmendy/Projects/presentation/pitch`: replayable timed entrances, horizontal object arrivals, and a persistent progress element. Palette, layout, typography and orbital pulse drawing are specific to OrVitals. Reduced-motion and print views show final states.

Content sources are the frontend implementation, simulation, and ML package. The root repository README still describes an earlier frontend scaffold. The deck makes no real-flight, medical-validation, or live-ML-integration claim.

To publish, import this repository into Netlify or Vercel with `pitch` as the project root. The hosting configurations build the deck and serve `dist` with SPA route fallback. Alternatively upload `dist` to a public static host. For a subdirectory deployment use `bun run build --base /your-path/`.

Hosting follows the [Slidev hosting guide](https://sli.dev/guide/hosting). After deployment, open the entire `https://...` URL in a signed-out private window and check all seven slides load without login or permissions. Submit that full public URL. No public deployment URL has been created by this change.

## Live presentation and demo (5 minutes)

`presentation.md` (in French, `presentation.en.md` for the English version) is a separate deck for presenting OrVitals live: the challenge, our answer, a
live demo of the app, how it answers the challenge, the architecture and next steps. It shares this
project's components but uses the app's own look (`layouts/station.vue`, Geist fonts bundled
locally, so it needs no network). The speaker notes give a time budget per slide that adds up to
5:00, with the click path for the demo.

```bash
bun slidev              # from the repository root: installs and opens this deck
bun run dev:demo        # same, from pitch/ (press P for presenter mode with notes and timer)
bun slidev presentation.en.md   # English version (or bun run dev:demo:en from pitch/)
bun run build:demo      # static build in dist-demo/
bun run export:demo     # PDF, needs playwright-chromium
```

Before presenting, start and reseed the demo stack from the repository root
(`bun run demo:up`, then `bun run demo:reseed`) and open http://localhost:8080 on the crew screen.
Slide 5 has an "Open the live app" button and a "Backup video" button. The last slide plays the same
video in case the live demo fails. The 29-second video comes from `video/` and is not committed:
render it with `bun video` at the repository root, which also copies it here.
