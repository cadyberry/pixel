import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./tools/landing/landing.component').then(m => m.LandingComponent) },
  { path: 'paint', loadComponent: () => import('./tools/paint/paint.component').then(m => m.PaintComponent) },
  { path: 'kaleidoscope', loadComponent: () => import('./tools/kaleidoscope/kaleidoscope.component').then(m => m.KaleidoscopeComponent) },
  { path: 'ascii', loadComponent: () => import('./tools/ascii-converter/ascii-converter.component').then(m => m.AsciiConverterComponent) },
  { path: 'generative', loadComponent: () => import('./tools/generative-art/generative-art.component').then(m => m.GenerativeArtComponent) },
  { path: 'pixel-editor', loadComponent: () => import('./tools/pixel-editor/pixel-editor.component').then(m => m.PixelEditorComponent) },
  { path: 'gif-maker', loadComponent: () => import('./tools/gif-maker/gif-maker.component').then(m => m.GifMakerComponent) },
  { path: 'digital-rain', loadComponent: () => import('./tools/digital-rain/digital-rain.component').then(m => m.DigitalRainComponent) },
  { path: '**', redirectTo: '' },
];
