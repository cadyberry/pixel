import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css',
})
export class LandingComponent {
  tools = [
    { name: 'Paint',          desc: 'Freehand drawing with 8 brush types, shapes, fill, and full color palette', route: '/paint',        icon: '🖌' },
    { name: 'Kaleidoscope',   desc: 'Draw mirrored across 2–16 axes of symmetry simultaneously',                route: '/kaleidoscope', icon: '✦' },
    { name: 'ASCII Art',      desc: 'Drop in a photo and convert it to ASCII characters in real time',          route: '/ascii',        icon: 'A>' },
    { name: 'Generative Art', desc: 'Recursive patterns, Lissajous curves, and particle systems you can export', route: '/generative',  icon: '◎' },
    { name: 'Pixel Editor',   desc: 'Grid-snapped pixel art with animation frames, sprite sheets, and GIF export', route: '/pixel-editor', icon: '▪' },
    { name: 'GIF Maker',      desc: 'Create animated GIFs from procedural visuals — bouncing, spirals, waves, and more', route: '/gif-maker', icon: '▶' },
    { name: 'Digital Rain',   desc: 'Falling Matrix-style characters with glowing trails — export as GIF or PNG', route: '/digital-rain', icon: '雨' },
  ];
}
