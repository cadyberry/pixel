import { Component, AfterViewInit, ViewChild, ElementRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToolHintsComponent } from '../../components/tool-hints/tool-hints.component';

type Tool = 'pencil' | 'brush' | 'spray' | 'eraser' | 'fill' | 'line' | 'rect' | 'circle' | 'text';
type BrushType = 'round' | 'flat' | 'chalk' | 'scatter' | 'glitter' | 'neon' | 'watercolor' | 'fur';

@Component({
  selector: 'app-paint',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ToolHintsComponent],
  templateUrl: './paint.component.html',
  styleUrl: './paint.component.css'
})
export class PaintComponent implements AfterViewInit, OnDestroy {
  @ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('colorPicker') colorPickerRef!: ElementRef<HTMLInputElement>;

  private ctx!: CanvasRenderingContext2D;
  private drawing = false;
  private lastX = 0;
  private lastY = 0;
  private history: ImageData[] = [];
  private snapshot: ImageData | null = null;
  private shapeStartX = 0;
  private shapeStartY = 0;

  canvasWidth = 800;
  canvasHeight = 500;
  activeTool: Tool = 'brush';
  brushType: BrushType = 'round';
  brushSize = 8;
  opacity = 100;
  fgColor = '#e94560';
  bgColor = '#ffffff';
  mouseX = 0;
  mouseY = 0;


  canvasSizes = [
    { label: '800 × 500', w: 800, h: 500 },
    { label: '1024 × 600', w: 1024, h: 600 },
    { label: '600 × 600', w: 600, h: 600 },
    { label: '400 × 400', w: 400, h: 400 },
  ];

  tools: { id: Tool; label: string }[] = [
    { id: 'pencil', label: 'Pencil' },
    { id: 'brush', label: 'Brush' },
    { id: 'spray', label: 'Spray' },
    { id: 'eraser', label: 'Eraser' },
    { id: 'fill', label: 'Fill' },
    { id: 'line', label: 'Line' },
    { id: 'rect', label: 'Rect' },
    { id: 'circle', label: 'Circle' },
    { id: 'text', label: 'Text' },
  ];

  brushTypes: { id: BrushType; label: string }[] = [
    { id: 'round', label: 'Round' },
    { id: 'flat', label: 'Flat' },
    { id: 'chalk', label: 'Chalk' },
    { id: 'scatter', label: 'Scatter' },
    { id: 'glitter', label: 'Glitter' },
    { id: 'neon', label: 'Neon' },
    { id: 'watercolor', label: 'Water' },
    { id: 'fur', label: 'Fur' },
  ];

  paletteColors: string[] = [
    '#000000', '#ffffff', '#808080', '#c0c0c0', '#800000',
    '#ff0000', '#808000', '#ffff00', '#008000', '#00ff00',
    '#008080', '#00ffff', '#000080', '#0000ff', '#800080',
    '#ff00ff', '#ff6600', '#ff9900', '#99cc00', '#339966',
    '#33cccc', '#3366ff', '#6633cc', '#cc33ff', '#e94560',
  ];

  customColors: string[] = [];
  mobileBrushesOpen = false;
  mobileColorsOpen = false;

  private boundMouseMove: any;
  private boundMouseUp: any;

  ngAfterViewInit() {
    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    this.clearCanvas();
    this.saveHistory();

    document.body.classList.add('paint-active');

    this.boundMouseMove = this.onMouseMove.bind(this);
    this.boundMouseUp = this.onMouseUp.bind(this);
    window.addEventListener('mousemove', this.boundMouseMove);
    window.addEventListener('mouseup', this.boundMouseUp);
  }

  ngOnDestroy() {
    document.body.classList.remove('paint-active');
    window.removeEventListener('mousemove', this.boundMouseMove);
    window.removeEventListener('mouseup', this.boundMouseUp);
  }

  private getPos(e: MouseEvent | TouchEvent): { x: number; y: number } {
    const canvas = this.canvasRef.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    if ('touches' in e) {
      const touch = e.touches[0];
      return {
        x: (touch.clientX - rect.left) * scaleX,
        y: (touch.clientY - rect.top) * scaleY
      };
    }
    return {
      x: ((e as MouseEvent).clientX - rect.left) * scaleX,
      y: ((e as MouseEvent).clientY - rect.top) * scaleY
    };
  }

  private saveHistory() {
    const data = this.ctx.getImageData(0, 0, this.canvasWidth, this.canvasHeight);
    this.history.push(data);
    if (this.history.length > 30) this.history.shift();
  }

  onMouseDown(e: MouseEvent | TouchEvent) {
    e.preventDefault();
    const pos = this.getPos(e);

    if (this.activeTool === 'fill') {
      this.saveHistory();
      this.floodFill(Math.round(pos.x), Math.round(pos.y), this.fgColor);
      return;
    }

    if (this.activeTool === 'text') {
      const text = prompt('Enter text:');
      if (text) {
        this.saveHistory();
        this.ctx.globalAlpha = this.opacity / 100;
        this.ctx.fillStyle = this.fgColor;
        this.ctx.font = `${this.brushSize * 2}px sans-serif`;
        this.ctx.fillText(text, pos.x, pos.y);
        this.ctx.globalAlpha = 1;
      }
      return;
    }

    this.drawing = true;
    this.lastX = pos.x;
    this.lastY = pos.y;
    this.saveHistory();

    if (['line', 'rect', 'circle'].includes(this.activeTool)) {
      this.snapshot = this.ctx.getImageData(0, 0, this.canvasWidth, this.canvasHeight);
      this.shapeStartX = pos.x;
      this.shapeStartY = pos.y;
    } else {
      this.drawAt(pos.x, pos.y);
    }
  }

  onMouseMove(e: MouseEvent | TouchEvent) {
    const pos = this.getPos(e);
    this.mouseX = Math.round(pos.x);
    this.mouseY = Math.round(pos.y);

    if (!this.drawing) return;

    if (['line', 'rect', 'circle'].includes(this.activeTool)) {
      this.ctx.putImageData(this.snapshot!, 0, 0);
      this.drawShape(pos.x, pos.y);
    } else {
      this.drawAt(pos.x, pos.y);
      this.lastX = pos.x;
      this.lastY = pos.y;
    }
  }

  onMouseUp() {
    if (this.drawing) {
      this.drawing = false;
      this.snapshot = null;
    }
  }

  private drawAt(x: number, y: number) {
    const ctx = this.ctx;
    ctx.globalAlpha = this.opacity / 100;

    if (this.activeTool === 'eraser') {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(x, y, this.brushSize / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      return;
    }

    if (this.activeTool === 'pencil') {
      ctx.strokeStyle = this.fgColor;
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.lastX, this.lastY);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }

    if (this.activeTool === 'spray') {
      this.drawSpray(x, y);
      ctx.globalAlpha = 1;
      return;
    }

    // Brush tool — dispatch by brush type
    this.drawBrush(x, y);
    ctx.globalAlpha = 1;
  }

  private drawBrush(x: number, y: number) {
    const ctx = this.ctx;
    const s = this.brushSize;
    ctx.fillStyle = this.fgColor;
    ctx.strokeStyle = this.fgColor;

    switch (this.brushType) {
      case 'round':
        ctx.beginPath();
        ctx.arc(x, y, s / 2, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'flat':
        ctx.fillRect(x - s, y - s / 6, s * 2, s / 3);
        break;

      case 'chalk':
        for (let i = 0; i < s; i++) {
          const ox = (Math.random() - 0.5) * s;
          const oy = (Math.random() - 0.5) * s;
          const sz = 1 + Math.random() * 2;
          ctx.globalAlpha = (this.opacity / 100) * (0.3 + Math.random() * 0.4);
          ctx.fillRect(x + ox, y + oy, sz, sz);
        }
        break;

      case 'scatter':
        for (let i = 0; i < 8; i++) {
          const ox = (Math.random() - 0.5) * s * 2;
          const oy = (Math.random() - 0.5) * s * 2;
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, s / 6, 0, Math.PI * 2);
          ctx.fill();
        }
        break;

      case 'glitter': {
        const glitterColors = ['#ffd700', '#ff69b4', '#00ffff', '#ff6347', '#7fff00', '#da70d6', '#ffffff'];
        for (let i = 0; i < 18; i++) {
          const angle = Math.random() * Math.PI * 2;
          const dist = Math.random() * s;
          const ox = Math.cos(angle) * dist;
          const oy = Math.sin(angle) * dist;
          ctx.fillStyle = glitterColors[Math.floor(Math.random() * glitterColors.length)];
          ctx.fillRect(x + ox, y + oy, 1 + Math.random() * 2, 1 + Math.random() * 2);
        }
        break;
      }

      case 'neon':
        for (let r = s; r > 0; r -= s / 5) {
          ctx.globalAlpha = (this.opacity / 100) * 0.08;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = this.fgColor;
          ctx.fill();
        }
        ctx.globalAlpha = this.opacity / 100;
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        break;

      case 'watercolor':
        for (let i = 0; i < 6; i++) {
          const ox = (Math.random() - 0.5) * s;
          const oy = (Math.random() - 0.5) * s;
          ctx.globalAlpha = (this.opacity / 100) * 0.06;
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, s * 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
        break;

      case 'fur':
        for (let i = 0; i < 6; i++) {
          const angle = Math.random() * Math.PI * 2;
          const len = s * 0.5 + Math.random() * s * 0.5;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
          ctx.stroke();
        }
        break;
    }
  }

  private drawSpray(x: number, y: number) {
    const ctx = this.ctx;
    const count = Math.round(this.brushSize * 1.5);
    ctx.fillStyle = this.fgColor;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * this.brushSize;
      ctx.fillRect(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist, 1, 1);
    }
  }

  private drawShape(x: number, y: number) {
    const ctx = this.ctx;
    ctx.globalAlpha = this.opacity / 100;
    ctx.strokeStyle = this.fgColor;
    ctx.lineWidth = this.brushSize;
    ctx.lineCap = 'round';

    switch (this.activeTool) {
      case 'line':
        ctx.beginPath();
        ctx.moveTo(this.shapeStartX, this.shapeStartY);
        ctx.lineTo(x, y);
        ctx.stroke();
        break;

      case 'rect':
        ctx.strokeRect(
          this.shapeStartX, this.shapeStartY,
          x - this.shapeStartX, y - this.shapeStartY
        );
        break;

      case 'circle': {
        const rx = Math.abs(x - this.shapeStartX) / 2;
        const ry = Math.abs(y - this.shapeStartY) / 2;
        const cx = this.shapeStartX + (x - this.shapeStartX) / 2;
        const cy = this.shapeStartY + (y - this.shapeStartY) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
    }
    ctx.globalAlpha = 1;
  }

  private floodFill(startX: number, startY: number, fillColorHex: string) {
    const w = this.canvasWidth;
    const h = this.canvasHeight;
    const imageData = this.ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    const idx = (startY * w + startX) * 4;
    const targetR = data[idx], targetG = data[idx + 1], targetB = data[idx + 2], targetA = data[idx + 3];

    const fc = this.hexToRgb(fillColorHex);
    if (targetR === fc.r && targetG === fc.g && targetB === fc.b && targetA === 255) return;

    const visited = new Uint8Array(w * h);
    const stack: number[] = [startX, startY];

    while (stack.length > 0) {
      const y = stack.pop()!;
      const x = stack.pop()!;
      const pi = y * w + x;
      if (x < 0 || x >= w || y < 0 || y >= h || visited[pi]) continue;
      const i = pi * 4;
      if (data[i] !== targetR || data[i + 1] !== targetG || data[i + 2] !== targetB || data[i + 3] !== targetA) continue;

      visited[pi] = 1;
      data[i] = fc.r; data[i + 1] = fc.g; data[i + 2] = fc.b; data[i + 3] = 255;

      stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }

    this.ctx.putImageData(imageData, 0, 0);
  }

  private hexToRgb(hex: string) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return { r, g, b };
  }

  undo() {
    if (this.history.length > 1) {
      this.history.pop();
      this.ctx.putImageData(this.history[this.history.length - 1], 0, 0);
    }
  }

  clearCanvas() {
    this.ctx.globalAlpha = 1;
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);
  }

  clearAndSave() {
    this.saveHistory();
    this.clearCanvas();
  }

  saveImage() {
    const link = document.createElement('a');
    link.download = 'modernpaint-artwork.png';
    link.href = this.canvasRef.nativeElement.toDataURL('image/png');
    link.click();
  }


  setTool(tool: Tool) {
    this.activeTool = tool;
  }

  setBrushType(bt: BrushType) {
    this.brushType = bt;
  }

  selectPaletteColor(color: string) {
    this.fgColor = color;
  }

  addCustomColor() {
    if (!this.customColors.includes(this.fgColor)) {
      this.customColors.push(this.fgColor);
    }
  }

  openColorPicker() {
    this.colorPickerRef.nativeElement.click();
  }

  onColorPicked(e: Event) {
    this.fgColor = (e.target as HTMLInputElement).value;
  }

  onCanvasSizeChange(e: Event) {
    const val = (e.target as HTMLSelectElement).value;
    const size = this.canvasSizes.find(s => s.label === val);
    if (size) {
      const currentData = this.ctx.getImageData(0, 0, this.canvasWidth, this.canvasHeight);
      this.canvasWidth = size.w;
      this.canvasHeight = size.h;
      setTimeout(() => {
        this.ctx = this.canvasRef.nativeElement.getContext('2d', { willReadFrequently: true })!;
        this.clearCanvas();
        this.ctx.putImageData(currentData, 0, 0);
        this.history = [];
        this.saveHistory();
      });
    }
  }

  onTouchStart(e: TouchEvent) { this.onMouseDown(e); }
  onTouchMove(e: TouchEvent) { e.preventDefault(); this.onMouseMove(e); }
  onTouchEnd() { this.onMouseUp(); }
}
