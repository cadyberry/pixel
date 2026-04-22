import {
  Component,
  AfterViewInit,
  OnDestroy,
  ViewChild,
  ElementRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToolHintsComponent } from '../../components/tool-hints/tool-hints.component';

@Component({
  selector: 'app-kaleidoscope',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ToolHintsComponent],
  templateUrl: './kaleidoscope.component.html',
  styleUrl: './kaleidoscope.component.css',
})
export class KaleidoscopeComponent implements AfterViewInit, OnDestroy {
  @ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;

  /* ---- public state bound to template ---- */
  axes = 6;
  reflection = true;
  brushSize = 8;
  opacity = 100;
  fgColor = '#e94560';

  canvasSize = 700;
  private resizeListener: (() => void) | null = null;

  /* ---- private drawing state ---- */
  private ctx!: CanvasRenderingContext2D;
  private drawing = false;
  private lastX = 0;
  private lastY = 0;
  private history: ImageData[] = [];
  private readonly maxHistory = 30;

  /* ---- global listeners ---- */
  private boundMouseMove!: (e: MouseEvent) => void;
  private boundMouseUp!: () => void;

  /* ================================================
     Lifecycle
     ================================================ */

  ngAfterViewInit(): void {
    this.updateCanvasSize();
    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true })!;

    // Fill with dark background
    this.fillBackground();
    this.pushHistory();

    document.body.classList.add('paint-active');

    this.boundMouseMove = this.onMouseMove.bind(this);
    this.boundMouseUp = this.onPointerUp.bind(this);
    window.addEventListener('mousemove', this.boundMouseMove);
    window.addEventListener('mouseup', this.boundMouseUp);
  }

  ngOnDestroy(): void {
    document.body.classList.remove('paint-active');
    window.removeEventListener('mousemove', this.boundMouseMove);
    window.removeEventListener('mouseup', this.boundMouseUp);
  }

  private updateCanvasSize(): void {
    const w = window.innerWidth;
    if (w <= 440) {
      this.canvasSize = Math.min(w - 16, 400);
    } else if (w <= 700) {
      this.canvasSize = Math.min(w - 24, 600);
    } else {
      this.canvasSize = 700;
    }
  }

  /* ================================================
     Coordinate helpers
     ================================================ */

  private getPos(e: MouseEvent | Touch): { x: number; y: number } {
    const canvas = this.canvasRef.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  /* ================================================
     History (undo support)
     ================================================ */

  private pushHistory(): void {
    const data = this.ctx.getImageData(0, 0, this.canvasSize, this.canvasSize);
    this.history.push(data);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
  }

  undo(): void {
    if (this.history.length > 1) {
      this.history.pop();
      this.ctx.putImageData(this.history[this.history.length - 1], 0, 0);
    }
  }

  /* ================================================
     Canvas actions
     ================================================ */

  clearCanvas(): void {
    this.pushHistory();
    this.fillBackground();
  }

  savePng(): void {
    const link = document.createElement('a');
    link.download = 'kaleidoscope.png';
    link.href = this.canvasRef.nativeElement.toDataURL('image/png');
    link.click();
  }


  onColorPicked(e: Event): void {
    this.fgColor = (e.target as HTMLInputElement).value;
  }

  /* ================================================
     Pointer / touch event handlers
     ================================================ */

  onPointerDown(e: MouseEvent): void {
    e.preventDefault();
    const pos = this.getPos(e);
    this.startStroke(pos.x, pos.y);
  }

  onTouchStart(e: TouchEvent): void {
    e.preventDefault();
    if (e.touches.length > 0) {
      const pos = this.getPos(e.touches[0]);
      this.startStroke(pos.x, pos.y);
    }
  }

  onTouchMove(e: TouchEvent): void {
    e.preventDefault();
    if (!this.drawing || e.touches.length === 0) return;
    const pos = this.getPos(e.touches[0]);
    this.continueStroke(pos.x, pos.y);
  }

  onPointerUp(): void {
    if (this.drawing) {
      this.drawing = false;
    }
  }

  /* ================================================
     Core drawing
     ================================================ */

  private startStroke(x: number, y: number): void {
    this.drawing = true;
    this.lastX = x;
    this.lastY = y;
    this.pushHistory();
    // Draw a single dot at the start point
    this.drawKaleidoscopeSegment(x, y, x, y);
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.drawing) return;
    const pos = this.getPos(e);
    this.continueStroke(pos.x, pos.y);
  }

  private continueStroke(x: number, y: number): void {
    this.drawKaleidoscopeSegment(this.lastX, this.lastY, x, y);
    this.lastX = x;
    this.lastY = y;
  }

  /**
   * For each axis of symmetry, rotate the line segment around the canvas
   * center and draw it.  When reflection is enabled, also draw the
   * horizontally-mirrored version of each rotated segment.
   */
  private drawKaleidoscopeSegment(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): void {
    const ctx = this.ctx;
    const cx = this.canvasSize / 2;
    const cy = this.canvasSize / 2;
    const n = this.axes;
    const angleStep = (Math.PI * 2) / n;

    ctx.lineWidth = this.brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = this.fgColor;
    ctx.globalAlpha = this.opacity / 100;

    for (let i = 0; i < n; i++) {
      const angle = angleStep * i;

      // --- Rotated stroke ---
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(x1 - cx, y1 - cy);
      ctx.lineTo(x2 - cx, y2 - cy);
      ctx.stroke();
      ctx.restore();

      // --- Reflected stroke ---
      if (this.reflection) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        ctx.scale(-1, 1); // horizontal mirror
        ctx.beginPath();
        ctx.moveTo(x1 - cx, y1 - cy);
        ctx.lineTo(x2 - cx, y2 - cy);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.globalAlpha = 1;
  }

  /* ================================================
     Helpers
     ================================================ */

  private fillBackground(): void {
    const ctx = this.ctx;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#111119';
    ctx.fillRect(0, 0, this.canvasSize, this.canvasSize);
  }
}
