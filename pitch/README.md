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
