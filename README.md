# pixel

Browser-based creative and generative art tools. No account, no backend — runs entirely in your browser.

## Tools

| | Tool | Description |
|-|------|-------------|
| 🖌 | **Paint** | Freehand drawing with 8 brush types, shapes, fill, and full color palette |
| ✦ | **Kaleidoscope** | Draw mirrored across 2–16 axes of symmetry simultaneously |
| A> | **ASCII Art** | Drop in a photo and convert it to ASCII characters in real time |
| ◎ | **Generative Art** | Recursive patterns, Lissajous curves, and particle systems you can export |
| ▪ | **Pixel Editor** | Grid-snapped pixel art with animation frames, sprite sheets, and GIF export |
| ▶ | **GIF Maker** | Create animated GIFs from procedural visuals — bouncing, spirals, waves, and more |
| 雨 | **Digital Rain** | Falling Matrix-style characters with glowing trails — export as GIF or PNG |

## Run locally

Requires [Node.js 18+](https://nodejs.org).

```bash
git clone https://github.com/cadyberry/pixel.git
cd pixel
npm install
npm start
```

Open [http://localhost:4200](http://localhost:4200).

## Build for production

```bash
npm run build
```

Output goes to `dist/pixel/browser/`. Deployable to any static host — Netlify, Vercel, GitHub Pages.

## Stack

Angular 19, standalone components, canvas-based rendering throughout. No external UI libraries, no server required.
