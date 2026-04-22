import {
  Component, AfterViewInit, ViewChild, ElementRef, OnDestroy, NgZone
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToolHintsComponent } from '../../components/tool-hints/tool-hints.component';
import { NotificationService } from '../../services/notification.service';

declare const GIF: any;

type GifState = 'idle' | 'previewing' | 'recording' | 'encoding' | 'done';

interface RainColumn {
  x: number;
  y: number;
  speed: number;
  chars: string[];
  length: number;
  flickerTimers: number[];
}

@Component({
  selector: 'app-digital-rain',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ToolHintsComponent],
  templateUrl: './digital-rain.component.html',
  styleUrl: './digital-rain.component.css'
})
export class DigitalRainComponent implements AfterViewInit, OnDestroy {
  @ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;

  private ctx!: CanvasRenderingContext2D;
  private animFrameId: number | null = null;
  private resizeListener: (() => void) | null = null;

  canvasSize = 512;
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
  galleryImageData = '';
  galleryOpen = false;

  // Rain parameters
  speed = 1.0;
  density = 0.7;
  fontSize = 16;
  trailLength = 20;

  // Color presets
  colorPresets = [
    { name: 'Matrix', value: '#00ff41' },
    { name: 'Cyan', value: '#00e5ff' },
    { name: 'Amber', value: '#ffab00' },
    { name: 'Violet', value: '#d050ff' },
    { name: 'Red', value: '#ff1744' },
    { name: 'White', value: '#e0e0e0' },
  ];
  activeColor = '#00ff41';

  // GIF settings
  fps = 20;

  // Animation state
  private columns: RainColumn[] = [];
  private lastTime = 0;

  // Character sets
  private readonly katakana = '\u30A0\u30A1\u30A2\u30A3\u30A4\u30A5\u30A6\u30A7\u30A8\u30A9\u30AA\u30AB\u30AC\u30AD\u30AE\u30AF\u30B0\u30B1\u30B2\u30B3\u30B4\u30B5\u30B6\u30B7\u30B8\u30B9\u30BA\u30BB\u30BC\u30BD\u30BE\u30BF\u30C0\u30C1\u30C2\u30C3\u30C4\u30C5\u30C6\u30C7\u30C8\u30C9\u30CA\u30CB\u30CC\u30CD\u30CE\u30CF\u30D0\u30D1\u30D2\u30D3\u30D4\u30D5\u30D6\u30D7\u30D8\u30D9\u30DA\u30DB\u30DC\u30DD\u30DE\u30DF';
  private readonly latin = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  private readonly digits = '0123456789';
  private allChars = '';

  // Script loaded flag
  private gifScriptLoaded = false;

  constructor(private ngZone: NgZone, private notify: NotificationService) {
    this.allChars = this.katakana + this.latin + this.digits;
  }

  ngAfterViewInit() {
    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d')!;
    document.body.classList.add('paint-active');
    this.updateCanvasSize();
    this.resizeListener = () => {
      if (this.gifState === 'idle' || this.gifState === 'previewing') {
        this.updateCanvasSize();
        this.initColumns();
      }
    };
    window.addEventListener('resize', this.resizeListener);
    this.initColumns();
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
      this.canvasSize = Math.min(w - 16, 360);
    } else if (w <= 700) {
      this.canvasSize = Math.min(w - 24, 480);
    } else {
      this.canvasSize = 512;
    }
  }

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

  // ───── Column Management ─────

  private initColumns() {
    this.columns = [];
    const colWidth = this.fontSize;
    const colCount = Math.floor(this.canvasSize / colWidth);
    const activeCount = Math.max(1, Math.round(colCount * this.density));

    // Create all potential column positions then pick a subset based on density
    const positions: number[] = [];
    for (let i = 0; i < colCount; i++) {
      positions.push(i * colWidth);
    }

    // Shuffle and pick
    for (let i = positions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [positions[i], positions[j]] = [positions[j], positions[i]];
    }

    for (let i = 0; i < activeCount; i++) {
      this.columns.push(this.createColumn(positions[i]));
    }
  }

  private createColumn(x: number): RainColumn {
    const length = this.trailLength + Math.floor(Math.random() * 15);
    const chars: string[] = [];
    const flickerTimers: number[] = [];
    for (let i = 0; i < length; i++) {
      chars.push(this.randomChar());
      flickerTimers.push(Math.random() * 2);
    }
    return {
      x,
      y: -Math.random() * this.canvasSize * 1.5,
      speed: (0.6 + Math.random() * 0.8) * this.speed,
      chars,
      length,
      flickerTimers,
    };
  }

  private randomChar(): string {
    return this.allChars[Math.floor(Math.random() * this.allChars.length)];
  }

  // ───── Preview Animation ─────

  private startPreview() {
    this.gifState = 'previewing';
    this.lastTime = performance.now();
    // Clear canvas to black before starting
    this.ctx.fillStyle = '#000000';
    this.ctx.fillRect(0, 0, this.canvasSize, this.canvasSize);
    this.ngZone.runOutsideAngular(() => this.animationLoop());
  }

  private stopPreview() {
    if (this.gifState === 'previewing') {
      this.gifState = 'idle';
    }
    this.cancelAnim();
  }

  private animationLoop() {
    if (this.gifState !== 'previewing' && this.gifState !== 'recording') return;
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.updateRain(dt);
    this.drawFrame();
    this.animFrameId = requestAnimationFrame(() => this.animationLoop());
  }

  private updateRain(dt: number) {
    const pixelSpeed = this.fontSize * 8 * this.speed;

    for (const col of this.columns) {
      col.y += col.speed * pixelSpeed * dt;

      // Flicker: randomly change characters
      for (let i = 0; i < col.length; i++) {
        col.flickerTimers[i] -= dt;
        if (col.flickerTimers[i] <= 0) {
          col.chars[i] = this.randomChar();
          col.flickerTimers[i] = 0.3 + Math.random() * 1.5;
        }
      }

      // Reset column when it's fully off screen
      if (col.y - col.length * this.fontSize > this.canvasSize) {
        col.y = -col.length * this.fontSize - Math.random() * this.canvasSize * 0.5;
        col.speed = (0.6 + Math.random() * 0.8) * this.speed;
      }
    }
  }

  private drawFrame() {
    const ctx = this.ctx;
    const size = this.canvasSize;

    // Fade effect for trails
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(0, 0, size, size);

    ctx.font = `${this.fontSize}px monospace`;
    ctx.textAlign = 'center';

    const r = parseInt(this.activeColor.slice(1, 3), 16);
    const g = parseInt(this.activeColor.slice(3, 5), 16);
    const b = parseInt(this.activeColor.slice(5, 7), 16);

    for (const col of this.columns) {
      for (let i = 0; i < col.length; i++) {
        const charY = col.y - i * this.fontSize;

        // Skip if off screen
        if (charY < -this.fontSize || charY > size + this.fontSize) continue;

        if (i === 0) {
          // Head character: bright white-green glow
          ctx.shadowColor = this.activeColor;
          ctx.shadowBlur = 15;
          ctx.fillStyle = '#ffffff';
          ctx.fillText(col.chars[i], col.x + this.fontSize / 2, charY);
          ctx.shadowBlur = 0;
        } else {
          // Trail: fade from bright to dim
          const fade = 1 - (i / col.length);
          const alpha = Math.max(0.05, fade * 0.9);
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
          ctx.fillText(col.chars[i], col.x + this.fontSize / 2, charY);
        }
      }
    }
  }

  // ───── Parameter Changes ─────

  onParamChange() {
    if (this.gifState !== 'previewing') return;
  }

  onDensityChange() {
    if (this.gifState === 'recording' || this.gifState === 'encoding') return;
    this.initColumns();
  }

  onFontSizeChange() {
    if (this.gifState === 'recording' || this.gifState === 'encoding') return;
    this.initColumns();
  }

  setColor(color: string) {
    this.activeColor = color;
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
    this.initColumns();
    this.lastTime = performance.now();

    // Clear canvas
    this.ctx.fillStyle = '#000000';
    this.ctx.fillRect(0, 0, this.canvasSize, this.canvasSize);

    this.ngZone.runOutsideAngular(() => this.animationLoop());

    const interval = 1000 / this.fps;
    this.recordInterval = setInterval(() => {
      if (this.cancelled || this.gifState !== 'recording') {
        this.clearRecordInterval();
        return;
      }
      const imageData = this.ctx.getImageData(0, 0, this.canvasSize, this.canvasSize);
      this.capturedFrames.push(imageData);
      this.recordedFrameCount = this.capturedFrames.length;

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
      this.initColumns();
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
      width: this.canvasSize,
      height: this.canvasSize,
      workerScript: 'assets/gif.worker.js'
    });

    this.gifInstance = gif;
    const delay = 1000 / this.fps;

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
        this.initColumns();
        this.startPreview();
      });
    });

    gif.render();
  }

  // ───── Output Actions ─────

  downloadGif() {
    if (!this.gifBlobUrl) return;
    const link = document.createElement('a');
    link.download = `digital-rain-${Date.now()}.gif`;
    link.href = this.gifBlobUrl;
    link.click();
  }

  savePng() {
    const link = document.createElement('a');
    link.download = `digital-rain-${Date.now()}.png`;
    link.href = this.canvasRef.nativeElement.toDataURL('image/png');
    link.click();
  }

  backToEditor() {
    this.clearDoneState();
    this.initColumns();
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

  openGallerySubmit() {
    if (this.gifBlob) {
      // Convert GIF blob to data URL for gallery submission
      const reader = new FileReader();
      reader.onload = () => {
        this.galleryImageData = reader.result as string;
        this.galleryOpen = true;
      };
      reader.readAsDataURL(this.gifBlob);
    } else {
      this.galleryImageData = this.canvasRef.nativeElement.toDataURL('image/png');
      this.galleryOpen = true;
    }
  }

  // ───── Randomize ─────

  randomize() {
    if (this.gifState === 'recording' || this.gifState === 'encoding') return;
    this.stopPreview();
    this.clearDoneState();

    this.speed = 0.3 + Math.random() * 2.2;
    this.density = 0.3 + Math.random() * 0.7;
    this.fontSize = 10 + Math.floor(Math.random() * 18);
    this.trailLength = 8 + Math.floor(Math.random() * 30);

    const preset = this.colorPresets[Math.floor(Math.random() * this.colorPresets.length)];
    this.activeColor = preset.value;

    this.initColumns();
    this.startPreview();
  }

  // ───── Helpers ─────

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
