import {
  Component, AfterViewInit, ViewChild, ElementRef, OnDestroy, NgZone
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToolHintsComponent } from '../../components/tool-hints/tool-hints.component';

type Mode = 'fractal' | 'lissajous' | 'particles' | 'flowfield' | 'attractor' | 'reaction' | 'audio';

interface Particle {
  x: number; y: number;
  vx: number; vy: number;
}

interface FlowParticle {
  x: number; y: number;
  prevX: number; prevY: number;
  speed: number;
  life: number;
  hue: number;
}

interface RDCell {
  a: number; b: number;
}

@Component({
  selector: 'app-generative-art',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ToolHintsComponent],
  templateUrl: './generative-art.component.html',
  styleUrl: './generative-art.component.css'
})
export class GenerativeArtComponent implements AfterViewInit, OnDestroy {
  @ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;

  private ctx!: CanvasRenderingContext2D;
  private animFrameId: number | null = null;
  private particles: Particle[] = [];

  canvasWidth = 800;
  canvasHeight = 600;
  private resizeListener: (() => void) | null = null;
  mode: Mode = 'fractal';


  lineColor = '#e94560';
  bgColor = '#0c0c14';

  // Fractal params
  fractalAngle = 30;
  fractalDepth = 10;
  fractalLength = 120;
  fractalLengthRatio = 0.72;

  // Lissajous params
  lissA = 3;
  lissB = 4;
  lissDelta = 1.57;
  lissPoints = 1000;

  // Particle params
  particleCount = 150;
  particleSpeed = 2;
  particleLineDistance = 80;
  particlesRunning = false;

  // Flow Field params
  flowScale = 0.005;
  flowParticleCount = 2000;
  flowSpeed = 2;
  flowTrailAlpha = 0.03;
  flowHueShift = 180;
  flowRunning = false;
  private flowParticles: FlowParticle[] = [];
  private flowSeed = Math.random() * 1000;
  private flowTime = 0;

  // Strange Attractor params
  attractorType: 'clifford' | 'dejong' | 'lorenz' = 'clifford';
  attractorIterations = 200000;
  attractorA = -1.4;
  attractorB = 1.6;
  attractorC = 1.0;
  attractorD = 0.7;
  attractorHueBase = 0;

  // Reaction-Diffusion params
  rdRunning = false;
  rdFeedRate = 0.055;
  rdKillRate = 0.062;
  rdDiffA = 1.0;
  rdDiffB = 0.5;
  private rdGrid: RDCell[][] = [];
  private rdNext: RDCell[][] = [];
  private rdWidth = 200;
  private rdHeight = 150;

  // Audio Reactive params
  audioRunning = false;
  audioStyle: 'bars' | 'wave' | 'radial' | 'terrain' = 'radial';
  audioSensitivity = 1.5;
  audioSmoothing = 0.8;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private audioData: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  private audioStream: MediaStream | null = null;
  private audioHue = 0;

  sidebarOpen = false;

  modes: { id: Mode; label: string }[] = [
    { id: 'fractal', label: 'Fractal' },
    { id: 'lissajous', label: 'Lissajous' },
    { id: 'particles', label: 'Particles' },
    { id: 'flowfield', label: 'Flow Field' },
    { id: 'attractor', label: 'Attractor' },
    { id: 'reaction', label: 'Reaction' },
    { id: 'audio', label: 'Audio' },
  ];

  constructor(private ngZone: NgZone) {}

  ngAfterViewInit() {
    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d')!;
    document.body.classList.add('paint-active');
    this.updateCanvasSize();
    this.resizeListener = () => this.updateCanvasSize();
    window.addEventListener('resize', this.resizeListener);
    this.draw();
  }

  private updateCanvasSize() {
    const w = window.innerWidth;
    if (w <= 440) {
      this.canvasWidth = Math.min(w - 16, 400);
      this.canvasHeight = Math.round(this.canvasWidth * 0.75);
    } else if (w <= 700) {
      this.canvasWidth = Math.min(w - 24, 600);
      this.canvasHeight = Math.round(this.canvasWidth * 0.75);
    } else {
      this.canvasWidth = 800;
      this.canvasHeight = 600;
    }
  }

  ngOnDestroy() {
    document.body.classList.remove('paint-active');
    this.stopAll();
    if (this.resizeListener) {
      window.removeEventListener('resize', this.resizeListener);
    }
  }

  private stopAll() {
    this.stopParticles();
    this.stopFlow();
    this.stopRD();
    this.stopAudio();
  }

  setMode(m: Mode) {
    this.stopAll();
    this.mode = m;
    this.draw();
  }

  draw() {
    if (this.mode === 'fractal') this.drawFractal();
    else if (this.mode === 'lissajous') this.drawLissajous();
    else if (this.mode === 'particles' && !this.particlesRunning) this.drawParticlesFrame();
    else if (this.mode === 'flowfield' && !this.flowRunning) this.drawFlowFieldStatic();
    else if (this.mode === 'attractor') this.drawAttractor();
    else if (this.mode === 'reaction' && !this.rdRunning) this.initRD();
    else if (this.mode === 'audio' && !this.audioRunning) this.drawAudioStatic();
  }

  // ───── Fractal Tree ─────

  private drawFractal() {
    const ctx = this.ctx;
    ctx.fillStyle = this.bgColor;
    ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);
    const angleRad = (this.fractalAngle * Math.PI) / 180;
    this.drawBranch(ctx, this.canvasWidth / 2, this.canvasHeight, this.fractalLength, -Math.PI / 2, this.fractalDepth, angleRad);
  }

  private drawBranch(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, angle: number, depth: number, spread: number) {
    if (depth <= 0 || len < 2) return;
    const x2 = x + Math.cos(angle) * len;
    const y2 = y + Math.sin(angle) * len;
    const hue = (depth / this.fractalDepth) * 360;
    ctx.strokeStyle = `hsl(${hue}, 70%, 55%)`;
    ctx.lineWidth = Math.max(1, depth * 0.8);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    const newLen = len * this.fractalLengthRatio;
    this.drawBranch(ctx, x2, y2, newLen, angle - spread, depth - 1, spread);
    this.drawBranch(ctx, x2, y2, newLen, angle + spread, depth - 1, spread);
  }

  // ───── Lissajous ─────

  private drawLissajous() {
    const ctx = this.ctx;
    const w = this.canvasWidth, h = this.canvasHeight;
    ctx.fillStyle = this.bgColor;
    ctx.fillRect(0, 0, w, h);
    const mx = w * 0.1, my = h * 0.1;
    const ax = (w - mx * 2) / 2, ay = (h - my * 2) / 2;
    const cx = w / 2, cy = h / 2;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= this.lissPoints; i++) {
      const t = (i / this.lissPoints) * Math.PI * 2;
      const x = cx + ax * Math.sin(this.lissA * t + this.lissDelta);
      const y = cy + ay * Math.sin(this.lissB * t);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, this.lineColor);
    grad.addColorStop(0.33, '#00ffff');
    grad.addColorStop(0.66, '#ff00ff');
    grad.addColorStop(1, this.lineColor);
    ctx.strokeStyle = grad;
    ctx.stroke();
  }

  // ───── Particles ─────

  toggleParticles() {
    this.particlesRunning ? this.stopParticles() : this.startParticles();
  }

  private initParticles() {
    this.particles = [];
    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        x: Math.random() * this.canvasWidth,
        y: Math.random() * this.canvasHeight,
        vx: (Math.random() - 0.5) * this.particleSpeed * 2,
        vy: (Math.random() - 0.5) * this.particleSpeed * 2
      });
    }
  }

  private startParticles() {
    this.initParticles();
    this.particlesRunning = true;
    this.ngZone.runOutsideAngular(() => this.particleLoop());
  }

  private stopParticles() {
    this.particlesRunning = false;
    this.cancelAnim();
  }

  private particleLoop() {
    if (!this.particlesRunning) return;
    this.updateAndDrawParticles();
    this.animFrameId = requestAnimationFrame(() => this.particleLoop());
  }

  private updateAndDrawParticles() {
    const ctx = this.ctx;
    const w = this.canvasWidth, h = this.canvasHeight;
    const dist = this.particleLineDistance;
    ctx.fillStyle = this.bgColor;
    ctx.fillRect(0, 0, w, h);
    for (const p of this.particles) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0) { p.x = 0; p.vx *= -1; }
      if (p.x > w) { p.x = w; p.vx *= -1; }
      if (p.y < 0) { p.y = 0; p.vy *= -1; }
      if (p.y > h) { p.y = h; p.vy *= -1; }
    }
    for (let i = 0; i < this.particles.length; i++) {
      for (let j = i + 1; j < this.particles.length; j++) {
        const dx = this.particles[i].x - this.particles[j].x;
        const dy = this.particles[i].y - this.particles[j].y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < dist) {
          ctx.strokeStyle = this.lineColor;
          ctx.globalAlpha = (1 - d / dist) * 0.6;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(this.particles[i].x, this.particles[i].y);
          ctx.lineTo(this.particles[j].x, this.particles[j].y);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.lineColor;
    for (const p of this.particles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawParticlesFrame() {
    this.initParticles();
    this.updateAndDrawParticles();
  }

  // ───── Flow Field ─────

  toggleFlow() {
    this.flowRunning ? this.stopFlow() : this.startFlow();
  }

  private startFlow() {
    this.flowRunning = true;
    this.flowTime = 0;
    this.flowSeed = Math.random() * 1000;
    this.initFlowParticles();
    const ctx = this.ctx;
    ctx.fillStyle = this.bgColor;
    ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);
    this.ngZone.runOutsideAngular(() => this.flowLoop());
  }

  private stopFlow() {
    this.flowRunning = false;
    this.cancelAnim();
  }

  private initFlowParticles() {
    this.flowParticles = [];
    for (let i = 0; i < this.flowParticleCount; i++) {
      this.flowParticles.push(this.createFlowParticle());
    }
  }

  private createFlowParticle(): FlowParticle {
    const x = Math.random() * this.canvasWidth;
    const y = Math.random() * this.canvasHeight;
    return {
      x, y, prevX: x, prevY: y,
      speed: 0.5 + Math.random() * this.flowSpeed,
      life: 100 + Math.random() * 200,
      hue: this.flowHueBase() + Math.random() * this.flowHueShift
    };
  }

  private flowHueBase(): number {
    const r = parseInt(this.lineColor.slice(1, 3), 16);
    const g = parseInt(this.lineColor.slice(3, 5), 16);
    const b = parseInt(this.lineColor.slice(5, 7), 16);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max === min) return 0;
    let h = 0;
    if (max === r) h = ((g - b) / (max - min)) * 60;
    else if (max === g) h = ((b - r) / (max - min)) * 60 + 120;
    else h = ((r - g) / (max - min)) * 60 + 240;
    return (h + 360) % 360;
  }

  private noise2D(x: number, y: number): number {
    // Simple value noise with smooth interpolation
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const n00 = this.hash2D(ix, iy);
    const n10 = this.hash2D(ix + 1, iy);
    const n01 = this.hash2D(ix, iy + 1);
    const n11 = this.hash2D(ix + 1, iy + 1);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  }

  private hash2D(x: number, y: number): number {
    let n = Math.sin(x * 127.1 + y * 311.7 + this.flowSeed) * 43758.5453;
    return n - Math.floor(n);
  }

  private flowLoop() {
    if (!this.flowRunning) return;
    const ctx = this.ctx;
    const w = this.canvasWidth, h = this.canvasHeight;

    // Fade trail
    ctx.fillStyle = `rgba(12, 12, 20, ${this.flowTrailAlpha})`;
    ctx.fillRect(0, 0, w, h);

    this.flowTime += 0.002;

    for (let i = 0; i < this.flowParticles.length; i++) {
      const p = this.flowParticles[i];
      p.prevX = p.x;
      p.prevY = p.y;

      const angle = this.noise2D(
        p.x * this.flowScale + this.flowTime,
        p.y * this.flowScale + this.flowTime
      ) * Math.PI * 4;

      p.x += Math.cos(angle) * p.speed;
      p.y += Math.sin(angle) * p.speed;
      p.life--;

      if (p.life <= 0 || p.x < 0 || p.x > w || p.y < 0 || p.y > h) {
        this.flowParticles[i] = this.createFlowParticle();
        continue;
      }

      ctx.strokeStyle = `hsla(${p.hue % 360}, 70%, 60%, 0.4)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.prevX, p.prevY);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }

    this.animFrameId = requestAnimationFrame(() => this.flowLoop());
  }

  private drawFlowFieldStatic() {
    const ctx = this.ctx;
    ctx.fillStyle = this.bgColor;
    ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.font = '14px Datatype, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Press Start to generate flow field', this.canvasWidth / 2, this.canvasHeight / 2);
  }

  // ───── Strange Attractors ─────

  private drawAttractor() {
    const ctx = this.ctx;
    const w = this.canvasWidth, h = this.canvasHeight;
    ctx.fillStyle = this.bgColor;
    ctx.fillRect(0, 0, w, h);

    const imgData = ctx.createImageData(w, h);
    const buf = imgData.data;
    const hitMap = new Float32Array(w * h);

    let x = 0.1, y = 0.1;
    const a = this.attractorA, b = this.attractorB, c = this.attractorC, d = this.attractorD;
    const n = this.attractorIterations;

    // Find bounds first
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let tx = x, ty = y;
    for (let i = 0; i < Math.min(n, 50000); i++) {
      let nx: number, ny: number;
      if (this.attractorType === 'clifford') {
        nx = Math.sin(a * ty) + c * Math.cos(a * tx);
        ny = Math.sin(b * tx) + d * Math.cos(b * ty);
      } else if (this.attractorType === 'dejong') {
        nx = Math.sin(a * ty) - Math.cos(b * tx);
        ny = Math.sin(c * tx) - Math.cos(d * ty);
      } else {
        // Lorenz projected to 2D
        const dt = 0.005;
        const sigma = a * 5 + 10, rho = Math.abs(b) * 10 + 20, beta = 2 + Math.abs(c);
        const dxdt = sigma * (ty - tx);
        const dydt = tx * (rho - 0.1) - ty;
        nx = tx + dxdt * dt;
        ny = ty + dydt * dt;
      }
      tx = nx; ty = ny;
      if (tx < minX) minX = tx; if (tx > maxX) maxX = tx;
      if (ty < minY) minY = ty; if (ty > maxY) maxY = ty;
    }

    const pad = 0.1;
    const rangeX = (maxX - minX) * (1 + pad) || 1;
    const rangeY = (maxY - minY) * (1 + pad) || 1;
    const ox = minX - rangeX * pad / 2;
    const oy = minY - rangeY * pad / 2;

    x = 0.1; y = 0.1;
    let maxHit = 0;
    for (let i = 0; i < n; i++) {
      let nx: number, ny: number;
      if (this.attractorType === 'clifford') {
        nx = Math.sin(a * y) + c * Math.cos(a * x);
        ny = Math.sin(b * x) + d * Math.cos(b * y);
      } else if (this.attractorType === 'dejong') {
        nx = Math.sin(a * y) - Math.cos(b * x);
        ny = Math.sin(c * x) - Math.cos(d * y);
      } else {
        const dt = 0.005;
        const sigma = a * 5 + 10, rho = Math.abs(b) * 10 + 20, beta = 2 + Math.abs(c);
        const dxdt = sigma * (y - x);
        const dydt = x * (rho - 0.1) - y;
        nx = x + dxdt * dt;
        ny = y + dydt * dt;
      }
      x = nx; y = ny;

      const px = Math.floor(((x - ox) / rangeX) * w);
      const py = Math.floor(((y - oy) / rangeY) * h);
      if (px >= 0 && px < w && py >= 0 && py < h) {
        hitMap[py * w + px]++;
        if (hitMap[py * w + px] > maxHit) maxHit = hitMap[py * w + px];
      }
    }

    // Render hitmap with color
    const hBase = this.attractorHueBase;
    for (let i = 0; i < w * h; i++) {
      if (hitMap[i] > 0) {
        const intensity = Math.log(hitMap[i] + 1) / Math.log(maxHit + 1);
        const hue = (hBase + intensity * 120) % 360;
        const light = 20 + intensity * 60;
        const rgb = this.hslToRgb(hue, 0.75, light / 100);
        const idx = i * 4;
        buf[idx] = rgb[0]; buf[idx + 1] = rgb[1]; buf[idx + 2] = rgb[2]; buf[idx + 3] = 255;
      } else {
        const idx = i * 4;
        buf[idx] = 12; buf[idx + 1] = 12; buf[idx + 2] = 20; buf[idx + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  private hslToRgb(h: number, s: number, l: number): number[] {
    h /= 360;
    const a2 = s * Math.min(l, 1 - l);
    const f = (n: number) => {
      const k = (n + h * 12) % 12;
      return l - a2 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
  }

  // ───── Reaction-Diffusion ─────

  toggleRD() {
    this.rdRunning ? this.stopRD() : this.startRD();
  }

  private initRD() {
    const w = this.rdWidth, h = this.rdHeight;
    this.rdGrid = [];
    this.rdNext = [];
    for (let y = 0; y < h; y++) {
      this.rdGrid[y] = [];
      this.rdNext[y] = [];
      for (let x = 0; x < w; x++) {
        this.rdGrid[y][x] = { a: 1, b: 0 };
        this.rdNext[y][x] = { a: 1, b: 0 };
      }
    }
    // Seed spots
    const spots = 5 + Math.floor(Math.random() * 10);
    for (let s = 0; s < spots; s++) {
      const cx = Math.floor(Math.random() * w);
      const cy = Math.floor(Math.random() * h);
      const r = 3 + Math.floor(Math.random() * 5);
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy <= r * r) {
            const nx = (cx + dx + w) % w;
            const ny = (cy + dy + h) % h;
            this.rdGrid[ny][nx].b = 1;
          }
        }
      }
    }
    this.drawRDFrame();
  }

  private startRD() {
    this.initRD();
    this.rdRunning = true;
    this.ngZone.runOutsideAngular(() => this.rdLoop());
  }

  private stopRD() {
    this.rdRunning = false;
    this.cancelAnim();
  }

  private rdLoop() {
    if (!this.rdRunning) return;
    // Multiple steps per frame for speed
    for (let s = 0; s < 8; s++) this.rdStep();
    this.drawRDFrame();
    this.animFrameId = requestAnimationFrame(() => this.rdLoop());
  }

  private rdStep() {
    const w = this.rdWidth, h = this.rdHeight;
    const dA = this.rdDiffA, dB = this.rdDiffB;
    const f = this.rdFeedRate, k = this.rdKillRate;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cell = this.rdGrid[y][x];
        const a = cell.a, b = cell.b;

        // Laplacian (5-point stencil, wrapping)
        const up = this.rdGrid[(y - 1 + h) % h][x];
        const down = this.rdGrid[(y + 1) % h][x];
        const left = this.rdGrid[y][(x - 1 + w) % w];
        const right = this.rdGrid[y][(x + 1) % w];

        const lapA = up.a + down.a + left.a + right.a - 4 * a;
        const lapB = up.b + down.b + left.b + right.b - 4 * b;

        const abb = a * b * b;
        this.rdNext[y][x].a = a + (dA * lapA - abb + f * (1 - a));
        this.rdNext[y][x].b = b + (dB * lapB + abb - (k + f) * b);

        // Clamp
        if (this.rdNext[y][x].a < 0) this.rdNext[y][x].a = 0;
        if (this.rdNext[y][x].a > 1) this.rdNext[y][x].a = 1;
        if (this.rdNext[y][x].b < 0) this.rdNext[y][x].b = 0;
        if (this.rdNext[y][x].b > 1) this.rdNext[y][x].b = 1;
      }
    }

    // Swap
    const tmp = this.rdGrid;
    this.rdGrid = this.rdNext;
    this.rdNext = tmp;
  }

  private drawRDFrame() {
    const ctx = this.ctx;
    const w = this.rdWidth, h = this.rdHeight;
    const cw = this.canvasWidth, ch = this.canvasHeight;
    const imgData = ctx.createImageData(w, h);
    const buf = imgData.data;
    const hBase = this.flowHueBase();

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const cell = this.rdGrid[y][x];
        const val = cell.a - cell.b;
        const v = Math.max(0, Math.min(1, val));
        const hue = (hBase + (1 - v) * 60) % 360;
        const rgb = this.hslToRgb(hue, 0.6, v * 0.7);
        buf[idx] = rgb[0]; buf[idx + 1] = rgb[1]; buf[idx + 2] = rgb[2]; buf[idx + 3] = 255;
      }
    }

    // Scale up to canvas
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w; tempCanvas.height = h;
    tempCanvas.getContext('2d')!.putImageData(imgData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tempCanvas, 0, 0, cw, ch);
  }

  // ───── Audio Reactive ─────

  async toggleAudio() {
    if (this.audioRunning) {
      this.stopAudio();
    } else {
      await this.startAudio();
    }
  }

  private async startAudio() {
    try {
      this.audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.audioCtx = new AudioContext();
      const source = this.audioCtx.createMediaStreamSource(this.audioStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = this.audioSmoothing;
      source.connect(this.analyser);
      this.audioData = new Uint8Array(this.analyser.frequencyBinCount);
      this.audioRunning = true;
      this.ngZone.runOutsideAngular(() => this.audioLoop());
    } catch {
      // Mic denied — draw message
      const ctx = this.ctx;
      ctx.fillStyle = this.bgColor;
      ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.font = '14px Datatype, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Microphone access required', this.canvasWidth / 2, this.canvasHeight / 2);
    }
  }

  private stopAudio() {
    this.audioRunning = false;
    this.cancelAnim();
    if (this.audioStream) {
      this.audioStream.getTracks().forEach(t => t.stop());
      this.audioStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close();
      this.audioCtx = null;
    }
    this.analyser = null;
  }

  private audioLoop() {
    if (!this.audioRunning || !this.analyser) return;
    this.analyser.getByteFrequencyData(this.audioData);
    this.drawAudioFrame();
    this.animFrameId = requestAnimationFrame(() => this.audioLoop());
  }

  private drawAudioFrame() {
    const ctx = this.ctx;
    const w = this.canvasWidth, h = this.canvasHeight;
    const data = this.audioData;
    const len = data.length;
    const sens = this.audioSensitivity;

    ctx.fillStyle = `rgba(12, 12, 20, 0.15)`;
    ctx.fillRect(0, 0, w, h);

    this.audioHue = (this.audioHue + 0.3) % 360;

    if (this.audioStyle === 'bars') {
      const barW = w / len;
      for (let i = 0; i < len; i++) {
        const v = (data[i] / 255) * sens;
        const barH = v * h * 0.8;
        const hue = (this.audioHue + i * (360 / len)) % 360;
        ctx.fillStyle = `hsla(${hue}, 80%, 55%, 0.8)`;
        ctx.fillRect(i * barW, h - barH, barW - 1, barH);
      }
    } else if (this.audioStyle === 'wave') {
      ctx.beginPath();
      ctx.lineWidth = 2;
      for (let i = 0; i < len; i++) {
        const v = (data[i] / 255) * sens;
        const x = (i / len) * w;
        const y = h / 2 + (v - 0.5) * h * 0.6;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, `hsl(${this.audioHue}, 80%, 55%)`);
      grad.addColorStop(0.5, `hsl(${(this.audioHue + 120) % 360}, 80%, 55%)`);
      grad.addColorStop(1, `hsl(${(this.audioHue + 240) % 360}, 80%, 55%)`);
      ctx.strokeStyle = grad;
      ctx.stroke();
    } else if (this.audioStyle === 'radial') {
      const cx = w / 2, cy = h / 2;
      const maxR = Math.min(w, h) * 0.4;
      for (let i = 0; i < len; i++) {
        const v = (data[i] / 255) * sens;
        const angle = (i / len) * Math.PI * 2;
        const r = maxR * 0.3 + v * maxR * 0.7;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        const hue = (this.audioHue + i * (360 / len)) % 360;
        ctx.strokeStyle = `hsla(${hue}, 80%, 60%, 0.6)`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * maxR * 0.3, cy + Math.sin(angle) * maxR * 0.3);
        ctx.lineTo(x, y);
        ctx.stroke();
        // Mirror
        ctx.beginPath();
        ctx.arc(x, y, v * 3, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${hue}, 80%, 70%, 0.4)`;
        ctx.fill();
      }
    } else if (this.audioStyle === 'terrain') {
      const rows = 30;
      const step = h / rows;
      for (let r = 0; r < rows; r++) {
        ctx.beginPath();
        const baseY = r * step + step;
        for (let i = 0; i < len; i++) {
          const dataIdx = Math.min(i + r * 2, len - 1);
          const v = (data[dataIdx] / 255) * sens;
          const x = (i / len) * w;
          const y = baseY - v * step * 2;
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
        const hue = (this.audioHue + r * 8) % 360;
        ctx.fillStyle = `hsla(${hue}, 60%, ${25 + r * 2}%, 0.3)`;
        ctx.fill();
        ctx.strokeStyle = `hsla(${hue}, 70%, 50%, 0.5)`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  private drawAudioStatic() {
    const ctx = this.ctx;
    ctx.fillStyle = this.bgColor;
    ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.font = '14px Datatype, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Press Start to enable microphone', this.canvasWidth / 2, this.canvasHeight / 2);
  }

  // ───── Actions ─────

  randomize() {
    if (this.mode === 'fractal') {
      this.fractalAngle = 10 + Math.random() * 50;
      this.fractalDepth = 5 + Math.floor(Math.random() * 8);
      this.fractalLength = 60 + Math.random() * 120;
      this.fractalLengthRatio = 0.55 + Math.random() * 0.25;
    } else if (this.mode === 'lissajous') {
      this.lissA = 1 + Math.floor(Math.random() * 10);
      this.lissB = 1 + Math.floor(Math.random() * 10);
      this.lissDelta = Math.random() * Math.PI * 2;
      this.lissPoints = 500 + Math.floor(Math.random() * 4500);
    } else if (this.mode === 'particles') {
      this.particleCount = 50 + Math.floor(Math.random() * 450);
      this.particleSpeed = 0.5 + Math.random() * 4;
      this.particleLineDistance = 40 + Math.random() * 120;
    } else if (this.mode === 'flowfield') {
      this.flowScale = 0.002 + Math.random() * 0.01;
      this.flowParticleCount = 500 + Math.floor(Math.random() * 3500);
      this.flowSpeed = 0.5 + Math.random() * 4;
      this.flowTrailAlpha = 0.01 + Math.random() * 0.06;
      this.flowHueShift = Math.random() * 360;
      this.flowSeed = Math.random() * 1000;
    } else if (this.mode === 'attractor') {
      this.attractorA = -2 + Math.random() * 4;
      this.attractorB = -2 + Math.random() * 4;
      this.attractorC = -2 + Math.random() * 4;
      this.attractorD = -2 + Math.random() * 4;
      this.attractorHueBase = Math.random() * 360;
      this.attractorIterations = 100000 + Math.floor(Math.random() * 400000);
      const types: ('clifford' | 'dejong' | 'lorenz')[] = ['clifford', 'dejong', 'lorenz'];
      this.attractorType = types[Math.floor(Math.random() * 3)];
    } else if (this.mode === 'reaction') {
      // Different Gray-Scott presets that produce interesting patterns
      const presets = [
        { f: 0.055, k: 0.062 }, // Spots
        { f: 0.030, k: 0.062 }, // Worms
        { f: 0.025, k: 0.060 }, // Maze
        { f: 0.040, k: 0.063 }, // Mitosis
        { f: 0.012, k: 0.050 }, // Holes
        { f: 0.014, k: 0.054 }, // Chaos
        { f: 0.018, k: 0.051 }, // Solitons
      ];
      const p = presets[Math.floor(Math.random() * presets.length)];
      this.rdFeedRate = p.f;
      this.rdKillRate = p.k;
    } else if (this.mode === 'audio') {
      const styles: ('bars' | 'wave' | 'radial' | 'terrain')[] = ['bars', 'wave', 'radial', 'terrain'];
      this.audioStyle = styles[Math.floor(Math.random() * 4)];
      this.audioSensitivity = 0.5 + Math.random() * 2.5;
    }
    this.randomizeColor();
    this.draw();
  }

  private randomizeColor() {
    const h = Math.floor(Math.random() * 360);
    this.lineColor = `hsl(${h}, 70%, 55%)`;
  }

  exportPNG() {
    if (this.mode !== 'particles' || !this.particlesRunning) this.draw();
    const link = document.createElement('a');
    link.download = `generative-${this.mode}.png`;
    link.href = this.canvasRef.nativeElement.toDataURL('image/png');
    link.click();
  }


  exportSVG() {
    let svg = '';
    if (this.mode === 'fractal') svg = this.buildFractalSVG();
    else if (this.mode === 'lissajous') svg = this.buildLissajousSVG();
    else { this.exportPNG(); return; }
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `generative-${this.mode}.svg`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  }

  get canExportSVG(): boolean {
    return this.mode === 'fractal' || this.mode === 'lissajous';
  }

  private buildFractalSVG(): string {
    const w = this.canvasWidth, h = this.canvasHeight;
    let lines = '';
    const angleRad = (this.fractalAngle * Math.PI) / 180;
    const collect = (x: number, y: number, len: number, angle: number, depth: number, spread: number) => {
      if (depth <= 0 || len < 2) return;
      const x2 = x + Math.cos(angle) * len, y2 = y + Math.sin(angle) * len;
      const hue = (depth / this.fractalDepth) * 360;
      lines += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="hsl(${hue}, 70%, 55%)" stroke-width="${Math.max(1, depth * 0.8).toFixed(1)}" stroke-linecap="round"/>\n`;
      const nl = len * this.fractalLengthRatio;
      collect(x2, y2, nl, angle - spread, depth - 1, spread);
      collect(x2, y2, nl, angle + spread, depth - 1, spread);
    };
    collect(w / 2, h, this.fractalLength, -Math.PI / 2, this.fractalDepth, angleRad);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${this.bgColor}"/>${lines}</svg>`;
  }

  private buildLissajousSVG(): string {
    const w = this.canvasWidth, h = this.canvasHeight;
    const mx = w * 0.1, my = h * 0.1;
    const ax = (w - mx * 2) / 2, ay = (h - my * 2) / 2;
    const cx = w / 2, cy = h / 2;
    let d = '';
    for (let i = 0; i <= this.lissPoints; i++) {
      const t = (i / this.lissPoints) * Math.PI * 2;
      const x = cx + ax * Math.sin(this.lissA * t + this.lissDelta);
      const y = cy + ay * Math.sin(this.lissB * t);
      d += i === 0 ? `M${x.toFixed(2)},${y.toFixed(2)}` : ` L${x.toFixed(2)},${y.toFixed(2)}`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${this.lineColor}"/><stop offset="33%" stop-color="#00ffff"/><stop offset="66%" stop-color="#ff00ff"/><stop offset="100%" stop-color="${this.lineColor}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="${this.bgColor}"/><path d="${d}" fill="none" stroke="url(#lg)" stroke-width="1.5"/></svg>`;
  }

  get deltaDisplay(): string {
    return (this.lissDelta / Math.PI).toFixed(2) + '\u03c0';
  }

  onParamChange() {
    if ((this.mode === 'particles' && this.particlesRunning) ||
        (this.mode === 'flowfield' && this.flowRunning) ||
        (this.mode === 'reaction' && this.rdRunning) ||
        (this.mode === 'audio' && this.audioRunning)) return;
    this.draw();
  }

  onParticleCountChange() {
    if (this.particlesRunning) { this.stopParticles(); this.startParticles(); }
  }

  private cancelAnim() {
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }
}
