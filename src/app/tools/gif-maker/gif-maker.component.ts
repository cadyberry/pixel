import {
  Component, AfterViewInit, ViewChild, ElementRef, OnDestroy, NgZone
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToolHintsComponent } from '../../components/tool-hints/tool-hints.component';
import { NotificationService } from '../../services/notification.service';

// gif.js has no type definitions — declare as ambient module
declare const GIF: any;

type Mode = 'bounce' | 'spiral' | 'wave' | 'pulse' | 'text';
type GifState = 'idle' | 'previewing' | 'recording' | 'encoding' | 'done';

@Component({
  selector: 'app-gif-maker',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ToolHintsComponent],
  templateUrl: './gif-maker.component.html',
  styleUrl: './gif-maker.component.css'
})
export class GifMakerComponent implements AfterViewInit, OnDestroy {
  @ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;

  private ctx!: CanvasRenderingContext2D;
  private animFrameId: number | null = null;
  private resizeListener: (() => void) | null = null;

  canvasWidth = 400;
  canvasHeight = 300;
  sidebarOpen = false;

  // GIF state machine
  gifState: GifState = 'idle';
  gifBlobUrl = '';
  private gifBlob: Blob | null = null;
  private capturedFrames: ImageData[] = [];
  private recordInterval: ReturnType<typeof setInterval> | null = null;
  private gifInstance: any = null;
  private cancelled = false;

  // Progress
  recordedFrameCount = 0;
  maxFrames = 60;
  encodingProgress = 0;

  // Gallery

  // Mode
  mode: Mode = 'bounce';
  modes: { id: Mode; label: string }[] = [
    { id: 'bounce', label: 'Bounce' },
    { id: 'spiral', label: 'Spiral' },
    { id: 'wave', label: 'Wave' },
    { id: 'pulse', label: 'Pulse' },
    { id: 'text', label: 'Text' },
  ];

  // Shared params
  bgColor = '#0c0c14';
  fgColor = '#e94560';
  fps = 20;

  // Bounce params
  private ballX = 0;
  private ballY = 0;
  private ballVx = 0;
  private ballVy = 0;
  ballRadius = 20;
  ballSpeed = 3;
  ballTrail = 0.15;

  // Spiral params
  spiralArms = 5;
  spiralSpeed = 2;
  spiralHueShift = 180;
  private spiralAngle = 0;

  // Wave params
  waveCount = 3;
  waveAmplitude = 40;
  waveFrequency = 2;
  private wavePhase = 0;

  // Pulse params
  pulseSpacing = 30;
  pulseSpeed = 2;
  pulseLineWidth = 2;
  private pulseOffset = 0;

  // Text params
  textContent = 'GIF';
  textSize = 60;
  textMotion: 'bounce' | 'spin' | 'pulse' = 'bounce';
  private textAngle = 0;
  private textScale = 1;
  private textX = 0;
  private textY = 0;
  private textVx = 0;
  private textVy = 0;

  // Animation timing
  private lastTime = 0;
  private animTime = 0;

  // Script loaded flag
  private gifScriptLoaded = false;

  constructor(private ngZone: NgZone, private notify: NotificationService) {}

  ngAfterViewInit() {
    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d')!;
    document.body.classList.add('paint-active');
    this.updateCanvasSize();
    this.resizeListener = () => {
      if (this.gifState === 'idle' || this.gifState === 'previewing') {
        this.updateCanvasSize();
      }
    };
    window.addEventListener('resize', this.resizeListener);
    this.initMode();
    this.loadGifScript();
    this.startPreview();
  }

  ngOnDestroy() {
    document.body.classList.remove('paint-active');
    this.stopPreview();
    this.cancelRecording();
    if (this.resizeListener) {
      window.removeEventListener('resize', this.resizeListener);
    }
    if (this.gifBlobUrl) {
      URL.revokeObjectURL(this.gifBlobUrl);
    }
  }

  private updateCanvasSize() {
    const w = window.innerWidth;
    if (w <= 440) {
      this.canvasWidth = Math.min(w - 16, 360);
      this.canvasHeight = Math.round(this.canvasWidth * 0.75);
    } else if (w <= 700) {
      this.canvasWidth = Math.min(w - 24, 400);
      this.canvasHeight = Math.round(this.canvasWidth * 0.75);
    } else {
      this.canvasWidth = 400;
      this.canvasHeight = 300;
    }
  }

  // Load gif.js from node_modules (bundled via assets)
  private loadGifScript() {
    if (this.gifScriptLoaded || typeof GIF !== 'undefined') {
      this.gifScriptLoaded = true;
      return;
    }
    const script = document.createElement('script');
    script.src = 'assets/gif.js';
    script.onload = () => { this.gifScriptLoaded = true; };
    script.onerror = () => {
      this.notify.show('Failed to load GIF encoder', 'error');
    };
    document.head.appendChild(script);
  }

  // ───── Mode Management ─────

  setMode(m: Mode) {
    if (this.gifState === 'recording' || this.gifState === 'encoding') return;
    this.stopPreview();
    this.mode = m;
    this.clearDoneState();
    this.initMode();
    this.startPreview();
  }

  initMode() {
    this.animTime = 0;
    if (this.mode === 'bounce') {
      this.ballX = this.canvasWidth / 2;
      this.ballY = this.canvasHeight / 2;
      this.ballVx = this.ballSpeed * 1.2;
      this.ballVy = this.ballSpeed * 0.8;
    } else if (this.mode === 'spiral') {
      this.spiralAngle = 0;
    } else if (this.mode === 'wave') {
      this.wavePhase = 0;
    } else if (this.mode === 'pulse') {
      this.pulseOffset = 0;
    } else if (this.mode === 'text') {
      this.textAngle = 0;
      this.textScale = 1;
      this.textX = this.canvasWidth / 2;
      this.textY = this.canvasHeight / 2;
      this.textVx = 1.5;
      this.textVy = 1;
    }
  }

  // ───── Preview Animation ─────

  private startPreview() {
    this.gifState = 'previewing';
    this.lastTime = performance.now();
    this.ngZone.runOutsideAngular(() => this.previewLoop());
  }

  private stopPreview() {
    if (this.gifState === 'previewing') {
      this.gifState = 'idle';
    }
    this.cancelAnim();
  }

  private previewLoop() {
    if (this.gifState !== 'previewing' && this.gifState !== 'recording') return;
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.animTime += dt;
    this.updateAnimation(dt);
    this.drawFrame();
    this.animFrameId = requestAnimationFrame(() => this.previewLoop());
  }

  private updateAnimation(dt: number) {
    if (this.mode === 'bounce') {
      this.ballX += this.ballVx * this.ballSpeed;
      this.ballY += this.ballVy * this.ballSpeed;
      if (this.ballX - this.ballRadius < 0) { this.ballX = this.ballRadius; this.ballVx = Math.abs(this.ballVx); }
      if (this.ballX + this.ballRadius > this.canvasWidth) { this.ballX = this.canvasWidth - this.ballRadius; this.ballVx = -Math.abs(this.ballVx); }
      if (this.ballY - this.ballRadius < 0) { this.ballY = this.ballRadius; this.ballVy = Math.abs(this.ballVy); }
      if (this.ballY + this.ballRadius > this.canvasHeight) { this.ballY = this.canvasHeight - this.ballRadius; this.ballVy = -Math.abs(this.ballVy); }
    } else if (this.mode === 'spiral') {
      this.spiralAngle += dt * this.spiralSpeed;
    } else if (this.mode === 'wave') {
      this.wavePhase += dt * 3;
    } else if (this.mode === 'pulse') {
      this.pulseOffset += dt * this.pulseSpeed * 30;
      if (this.pulseOffset > this.pulseSpacing) this.pulseOffset -= this.pulseSpacing;
    } else if (this.mode === 'text') {
      if (this.textMotion === 'bounce') {
        this.textX += this.textVx * 1.5;
        this.textY += this.textVy * 1.5;
        const hw = this.textSize * this.textContent.length * 0.3;
        const hh = this.textSize * 0.4;
        if (this.textX - hw < 0 || this.textX + hw > this.canvasWidth) this.textVx *= -1;
        if (this.textY - hh < 0 || this.textY + hh > this.canvasHeight) this.textVy *= -1;
      } else if (this.textMotion === 'spin') {
        this.textAngle += dt * 2;
      } else if (this.textMotion === 'pulse') {
        this.textScale = 0.8 + Math.sin(this.animTime * 3) * 0.3;
      }
    }
  }

  private drawFrame() {
    const ctx = this.ctx;
    const w = this.canvasWidth, h = this.canvasHeight;

    if (this.mode === 'bounce') {
      // Trail effect
      ctx.fillStyle = this.bgColor;
      ctx.globalAlpha = this.ballTrail;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;

      // Ball
      const gradient = ctx.createRadialGradient(
        this.ballX - this.ballRadius * 0.3, this.ballY - this.ballRadius * 0.3, 0,
        this.ballX, this.ballY, this.ballRadius
      );
      gradient.addColorStop(0, this.lightenColor(this.fgColor, 40));
      gradient.addColorStop(1, this.fgColor);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(this.ballX, this.ballY, this.ballRadius, 0, Math.PI * 2);
      ctx.fill();

      // Glow
      ctx.shadowColor = this.fgColor;
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(this.ballX, this.ballY, this.ballRadius * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'transparent';
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (this.mode === 'spiral') {
      ctx.fillStyle = this.bgColor;
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      const maxR = Math.min(w, h) * 0.45;
      for (let arm = 0; arm < this.spiralArms; arm++) {
        const armOffset = (arm / this.spiralArms) * Math.PI * 2;
        ctx.beginPath();
        for (let i = 0; i <= 200; i++) {
          const t = i / 200;
          const r = t * maxR;
          const angle = t * Math.PI * 6 + this.spiralAngle + armOffset;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        const hue = (arm * (360 / this.spiralArms) + this.spiralAngle * (180 / Math.PI) * this.spiralHueShift / 360) % 360;
        ctx.strokeStyle = `hsl(${hue}, 75%, 55%)`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else if (this.mode === 'wave') {
      ctx.fillStyle = this.bgColor;
      ctx.fillRect(0, 0, w, h);
      for (let waveIdx = 0; waveIdx < this.waveCount; waveIdx++) {
        ctx.beginPath();
        const yBase = h * (waveIdx + 1) / (this.waveCount + 1);
        for (let x = 0; x <= w; x++) {
          const y = yBase + Math.sin((x / w) * Math.PI * 2 * this.waveFrequency + this.wavePhase + waveIdx * 0.8) * this.waveAmplitude;
          x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        const hue = (waveIdx * (360 / this.waveCount) + this.animTime * 30) % 360;
        ctx.strokeStyle = `hsl(${hue}, 75%, 55%)`;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    } else if (this.mode === 'pulse') {
      ctx.fillStyle = this.bgColor;
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      const maxR = Math.sqrt(cx * cx + cy * cy);
      const count = Math.ceil(maxR / this.pulseSpacing) + 1;
      for (let i = 0; i < count; i++) {
        const r = i * this.pulseSpacing + this.pulseOffset;
        if (r > maxR) continue;
        const alpha = 1 - r / maxR;
        const hue = (i * 25 + this.animTime * 50) % 360;
        ctx.strokeStyle = `hsla(${hue}, 70%, 55%, ${alpha * 0.8})`;
        ctx.lineWidth = this.pulseLineWidth;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (this.mode === 'text') {
      ctx.fillStyle = this.bgColor;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      const tx = this.textMotion === 'bounce' ? this.textX : w / 2;
      const ty = this.textMotion === 'bounce' ? this.textY : h / 2;
      ctx.translate(tx, ty);
      if (this.textMotion === 'spin') ctx.rotate(this.textAngle);
      if (this.textMotion === 'pulse') ctx.scale(this.textScale, this.textScale);
      ctx.font = `bold ${this.textSize}px "Datatype", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // Text shadow/glow
      ctx.shadowColor = this.fgColor;
      ctx.shadowBlur = 15;
      ctx.fillStyle = this.fgColor;
      ctx.fillText(this.textContent, 0, 0);
      ctx.shadowBlur = 0;
      ctx.restore();
    }
  }

  // ───── Recording ─────

  startRecording() {
    if (!this.gifScriptLoaded && typeof GIF === 'undefined') {
      this.notify.show('GIF encoder not ready yet, try again in a moment', 'warning');
      return;
    }
    this.clearDoneState();
    this.capturedFrames = [];
    this.recordedFrameCount = 0;
    this.cancelled = false;
    this.gifState = 'recording';
    this.initMode();
    this.lastTime = performance.now();

    // Clear and draw first frame with no trail
    this.ctx.fillStyle = this.bgColor;
    this.ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);

    // Start the animation loop if not already running
    this.ngZone.runOutsideAngular(() => this.previewLoop());

    // Capture frames at configured FPS
    const interval = 1000 / this.fps;
    this.recordInterval = setInterval(() => {
      if (this.cancelled || this.gifState !== 'recording') {
        this.clearRecordInterval();
        return;
      }
      // Capture current canvas state
      const imageData = this.ctx.getImageData(0, 0, this.canvasWidth, this.canvasHeight);
      this.capturedFrames.push(imageData);
      this.recordedFrameCount = this.capturedFrames.length;

      // Auto-stop at max frames
      if (this.capturedFrames.length >= this.maxFrames) {
        this.ngZone.run(() => this.stopRecording());
      }
    }, interval);
  }

  stopRecording() {
    if (this.gifState !== 'recording') return;
    this.clearRecordInterval();
    this.cancelAnim();

    if (this.capturedFrames.length === 0) {
      this.notify.show('No frames captured', 'warning');
      this.gifState = 'idle';
      this.startPreview();
      return;
    }

    this.encodeGif();
  }

  cancelRecording() {
    this.cancelled = true;
    this.clearRecordInterval();
    this.cancelAnim();
    if (this.gifInstance) {
      this.gifInstance.abort();
      this.gifInstance = null;
    }
    this.capturedFrames = [];
    this.recordedFrameCount = 0;
    this.encodingProgress = 0;

    if (this.gifState === 'recording' || this.gifState === 'encoding') {
      this.gifState = 'idle';
      this.initMode();
      this.startPreview();
    }
  }

  private clearRecordInterval() {
    if (this.recordInterval) {
      clearInterval(this.recordInterval);
      this.recordInterval = null;
    }
  }

  // ───── Encoding ─────

  private encodeGif() {
    this.gifState = 'encoding';
    this.encodingProgress = 0;

    const gif = new GIF({
      workers: 2,
      quality: 10,
      width: this.canvasWidth,
      height: this.canvasHeight,
      workerScript: 'assets/gif.worker.js'
    });

    this.gifInstance = gif;
    const delay = 1000 / this.fps;

    // Add all captured frames
    for (const frame of this.capturedFrames) {
      gif.addFrame(frame, { delay, copy: true });
    }

    gif.on('progress', (p: number) => {
      this.ngZone.run(() => {
        this.encodingProgress = Math.round(p * 100);
      });
    });

    gif.on('finished', (blob: Blob) => {
      this.ngZone.run(() => {
        this.gifInstance = null;
        // Free captured frames
        this.capturedFrames = [];

        if (this.cancelled) return;

        this.gifBlob = blob;
        if (this.gifBlobUrl) URL.revokeObjectURL(this.gifBlobUrl);
        this.gifBlobUrl = URL.createObjectURL(blob);
        this.gifState = 'done';
        this.cancelAnim();
      });
    });

    gif.on('error', (err: any) => {
      this.ngZone.run(() => {
        this.gifInstance = null;
        this.capturedFrames = [];
        this.gifState = 'idle';
        this.notify.show('GIF encoding failed. Try fewer frames or smaller size.', 'error');
        this.initMode();
        this.startPreview();
      });
    });

    gif.render();
  }

  // ───── Output Actions ─────

  downloadGif() {
    if (!this.gifBlobUrl) return;
    const link = document.createElement('a');
    link.download = `animation-${this.mode}-${Date.now()}.gif`;
    link.href = this.gifBlobUrl;
    link.click();
  }

  backToEditor() {
    this.clearDoneState();
    this.initMode();
    this.startPreview();
  }

  private clearDoneState() {
    if (this.gifBlobUrl) {
      URL.revokeObjectURL(this.gifBlobUrl);
      this.gifBlobUrl = '';
    }
    this.gifBlob = null;
    this.capturedFrames = [];
    this.recordedFrameCount = 0;
    this.encodingProgress = 0;
    if (this.gifState === 'done') {
      this.gifState = 'idle';
    }
  }


  // ───── Randomize ─────

  randomize() {
    if (this.gifState === 'recording' || this.gifState === 'encoding') return;
    this.stopPreview();
    this.clearDoneState();

    const h = Math.floor(Math.random() * 360);
    this.fgColor = `hsl(${h}, 70%, 55%)`;

    if (this.mode === 'bounce') {
      this.ballRadius = 10 + Math.floor(Math.random() * 30);
      this.ballSpeed = 1 + Math.random() * 5;
      this.ballTrail = 0.05 + Math.random() * 0.3;
    } else if (this.mode === 'spiral') {
      this.spiralArms = 2 + Math.floor(Math.random() * 8);
      this.spiralSpeed = 0.5 + Math.random() * 4;
      this.spiralHueShift = Math.floor(Math.random() * 360);
    } else if (this.mode === 'wave') {
      this.waveCount = 1 + Math.floor(Math.random() * 6);
      this.waveAmplitude = 15 + Math.random() * 60;
      this.waveFrequency = 1 + Math.random() * 5;
    } else if (this.mode === 'pulse') {
      this.pulseSpacing = 15 + Math.floor(Math.random() * 50);
      this.pulseSpeed = 0.5 + Math.random() * 4;
      this.pulseLineWidth = 1 + Math.random() * 4;
    } else if (this.mode === 'text') {
      const words = ['GIF', 'WOW', 'HI', 'YO', 'OK', 'LOL', 'ART'];
      this.textContent = words[Math.floor(Math.random() * words.length)];
      this.textSize = 30 + Math.floor(Math.random() * 60);
      const motions: ('bounce' | 'spin' | 'pulse')[] = ['bounce', 'spin', 'pulse'];
      this.textMotion = motions[Math.floor(Math.random() * 3)];
    }

    this.initMode();
    this.startPreview();
  }

  onParamChange() {
    if (this.gifState !== 'previewing') return;
    // Re-init mode so new params take effect
    if (this.mode === 'bounce') {
      this.ballVx = (this.ballVx > 0 ? 1 : -1) * 1.2;
      this.ballVy = (this.ballVy > 0 ? 1 : -1) * 0.8;
    }
  }

  // ───── Helpers ─────

  private lightenColor(hex: string, amount: number): string {
    // Handle hsl() strings from randomize
    if (hex.startsWith('hsl')) return '#ffffff';
    const num = parseInt(hex.replace('#', ''), 16);
    const r = Math.min(255, ((num >> 16) & 0xff) + amount);
    const g = Math.min(255, ((num >> 8) & 0xff) + amount);
    const b = Math.min(255, (num & 0xff) + amount);
    return `rgb(${r},${g},${b})`;
  }

  private cancelAnim() {
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  get isRecordDisabled(): boolean {
    return this.gifState === 'recording' || this.gifState === 'encoding';
  }

  get fileSizeDisplay(): string {
    if (!this.gifBlob) return '';
    const kb = this.gifBlob.size / 1024;
    return kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.round(kb)} KB`;
  }
}
