import {
  Component,
  OnInit,
  OnDestroy,
  AfterViewInit,
  ViewChild,
  ViewChildren,
  ElementRef,
  QueryList,
  HostListener,
  Renderer2,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToolHintsComponent } from '../../components/tool-hints/tool-hints.component';

type Tool = 'pencil' | 'eraser' | 'fill' | 'line' | 'rect';
type Grid = (string | null)[][];

@Component({
  selector: 'app-pixel-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ToolHintsComponent],
  templateUrl: './pixel-editor.component.html',
  styleUrl: './pixel-editor.component.css',
})
export class PixelEditorComponent implements OnInit, OnDestroy, AfterViewInit {
  @ViewChild('pixelCanvas', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChildren('thumbCanvas') thumbRefs!: QueryList<ElementRef<HTMLCanvasElement>>;

  // Grid
  gridSize = 16;
  showGrid = true;

  // Tools
  activeTool: Tool = 'pencil';
  fgColor = '#ffffff';


  // Palette: 16 preset colors
  palette: string[] = [
    '#000000', '#555555', '#aaaaaa', '#ffffff',
    '#ff0000', '#ff8800', '#ffff00', '#88ff00',
    '#00ff00', '#00ff88', '#00ffff', '#0088ff',
    '#0000ff', '#8800ff', '#ff00ff', '#ff0088',
  ];

  // Frames
  frames: Grid[] = [];
  currentFrameIndex = 0;

  // Undo
  private undoStack: Grid[] = [];
  private readonly maxUndo = 30;

  // Drawing state
  private drawing = false;
  private lineStart: { x: number; y: number } | null = null;
  private rectStart: { x: number; y: number } | null = null;
  private previewGrid: Grid | null = null;

  // Canvas
  private ctx!: CanvasRenderingContext2D;
  private canvasSize = 512;
  private cellSize = 32;

  // Mobile
  mobileColorOpen = false;

  // Gallery submit integration
  galleryImageData = '';
  galleryOpen = false;

  private resizeObserver!: ResizeObserver;

  constructor(private renderer: Renderer2) {}

  ngOnInit(): void {
    this.renderer.addClass(document.body, 'paint-active');
    this.frames = [this.createEmptyGrid()];
  }

  ngAfterViewInit(): void {
    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d')!;
    this.fitCanvas();
    this.renderCanvas();
    this.renderAllThumbnails();

    this.resizeObserver = new ResizeObserver(() => {
      this.fitCanvas();
      this.renderCanvas();
    });
    const wrapper = canvas.parentElement;
    if (wrapper) {
      this.resizeObserver.observe(wrapper);
    }
  }

  ngOnDestroy(): void {
    this.renderer.removeClass(document.body, 'paint-active');
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.fitCanvas();
    this.renderCanvas();
  }

  // ===== Grid helpers =====

  private createEmptyGrid(): Grid {
    const grid: Grid = [];
    for (let y = 0; y < this.gridSize; y++) {
      grid[y] = [];
      for (let x = 0; x < this.gridSize; x++) {
        grid[y][x] = null;
      }
    }
    return grid;
  }

  private cloneGrid(grid: Grid): Grid {
    return grid.map(row => [...row]);
  }

  get currentGrid(): Grid {
    return this.frames[this.currentFrameIndex];
  }

  set currentGrid(g: Grid) {
    this.frames[this.currentFrameIndex] = g;
  }

  // ===== Canvas sizing =====

  private fitCanvas(): void {
    const canvas = this.canvasRef.nativeElement;
    const wrapper = canvas.parentElement;
    if (!wrapper) return;
    const maxW = wrapper.clientWidth - 16;
    const maxH = wrapper.clientHeight - 16;
    const available = Math.min(maxW, maxH, 800);
    this.cellSize = Math.floor(available / this.gridSize);
    this.canvasSize = this.cellSize * this.gridSize;
    canvas.width = this.canvasSize;
    canvas.height = this.canvasSize;
    canvas.style.width = this.canvasSize + 'px';
    canvas.style.height = this.canvasSize + 'px';
  }

  // ===== Rendering =====

  renderCanvas(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const grid = this.previewGrid || this.currentGrid;
    const cs = this.cellSize;

    // Clear
    ctx.clearRect(0, 0, this.canvasSize, this.canvasSize);

    // Checkerboard background for transparency
    for (let y = 0; y < this.gridSize; y++) {
      for (let x = 0; x < this.gridSize; x++) {
        const isLight = (x + y) % 2 === 0;
        ctx.fillStyle = isLight ? '#1a1a2a' : '#161626';
        ctx.fillRect(x * cs, y * cs, cs, cs);
      }
    }

    // Pixels
    for (let y = 0; y < this.gridSize; y++) {
      for (let x = 0; x < this.gridSize; x++) {
        const color = grid[y]?.[x];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x * cs, y * cs, cs, cs);
        }
      }
    }

    // Grid lines
    if (this.showGrid && this.cellSize >= 4) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i <= this.gridSize; i++) {
        const pos = i * cs + 0.5;
        ctx.moveTo(pos, 0);
        ctx.lineTo(pos, this.canvasSize);
        ctx.moveTo(0, pos);
        ctx.lineTo(this.canvasSize, pos);
      }
      ctx.stroke();
    }
  }

  // ===== Tools =====

  setTool(tool: Tool): void {
    this.activeTool = tool;
  }

  changeGridSize(size: number): void {
    this.gridSize = size;
    // Resize all frames
    this.frames = this.frames.map(() => this.createEmptyGrid());
    this.undoStack = [];
    this.fitCanvas();
    this.renderCanvas();
    this.renderAllThumbnails();
  }

  // ===== Drawing events =====

  private getCellFromEvent(e: MouseEvent): { x: number; y: number } | null {
    const canvas = this.canvasRef.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const px = (e.clientX - rect.left) * scaleX;
    const py = (e.clientY - rect.top) * scaleY;
    const x = Math.floor(px / this.cellSize);
    const y = Math.floor(py / this.cellSize);
    if (x < 0 || x >= this.gridSize || y < 0 || y >= this.gridSize) return null;
    return { x, y };
  }

  private getCellFromTouch(t: Touch): { x: number; y: number } | null {
    const canvas = this.canvasRef.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const px = (t.clientX - rect.left) * scaleX;
    const py = (t.clientY - rect.top) * scaleY;
    const x = Math.floor(px / this.cellSize);
    const y = Math.floor(py / this.cellSize);
    if (x < 0 || x >= this.gridSize || y < 0 || y >= this.gridSize) return null;
    return { x, y };
  }

  onPointerDown(e: MouseEvent): void {
    e.preventDefault();
    const cell = this.getCellFromEvent(e);
    if (!cell) return;

    if (this.activeTool === 'fill') {
      this.pushUndo();
      this.floodFill(cell.x, cell.y, this.fgColor);
      this.renderCanvas();
      this.renderCurrentThumbnail();
      return;
    }

    if (this.activeTool === 'line' || this.activeTool === 'rect') {
      this.pushUndo();
      this.drawing = true;
      if (this.activeTool === 'line') this.lineStart = cell;
      if (this.activeTool === 'rect') this.rectStart = cell;
      return;
    }

    // Pencil / eraser
    this.pushUndo();
    this.drawing = true;
    this.applyBrush(cell.x, cell.y);
    this.renderCanvas();
    this.renderCurrentThumbnail();
  }

  onPointerMove(e: MouseEvent): void {
    if (!this.drawing) return;
    e.preventDefault();
    const cell = this.getCellFromEvent(e);
    if (!cell) return;

    if (this.activeTool === 'line' && this.lineStart) {
      this.previewGrid = this.cloneGrid(this.currentGrid);
      this.drawLine(this.previewGrid, this.lineStart.x, this.lineStart.y, cell.x, cell.y, this.fgColor);
      this.renderCanvas();
      return;
    }

    if (this.activeTool === 'rect' && this.rectStart) {
      this.previewGrid = this.cloneGrid(this.currentGrid);
      this.drawRect(this.previewGrid, this.rectStart.x, this.rectStart.y, cell.x, cell.y, this.fgColor);
      this.renderCanvas();
      return;
    }

    this.applyBrush(cell.x, cell.y);
    this.renderCanvas();
    this.renderCurrentThumbnail();
  }

  onPointerUp(e?: MouseEvent | TouchEvent): void {
    if (!this.drawing) return;

    if (this.activeTool === 'line' && this.lineStart && this.previewGrid) {
      this.currentGrid = this.previewGrid;
      this.previewGrid = null;
      this.lineStart = null;
    }

    if (this.activeTool === 'rect' && this.rectStart && this.previewGrid) {
      this.currentGrid = this.previewGrid;
      this.previewGrid = null;
      this.rectStart = null;
    }

    this.drawing = false;
    this.renderCanvas();
    this.renderCurrentThumbnail();
  }

  // Touch support
  onTouchStart(e: TouchEvent): void {
    e.preventDefault();
    if (e.touches.length < 1) return;
    const cell = this.getCellFromTouch(e.touches[0]);
    if (!cell) return;

    if (this.activeTool === 'fill') {
      this.pushUndo();
      this.floodFill(cell.x, cell.y, this.fgColor);
      this.renderCanvas();
      this.renderCurrentThumbnail();
      return;
    }

    if (this.activeTool === 'line' || this.activeTool === 'rect') {
      this.pushUndo();
      this.drawing = true;
      if (this.activeTool === 'line') this.lineStart = cell;
      if (this.activeTool === 'rect') this.rectStart = cell;
      return;
    }

    this.pushUndo();
    this.drawing = true;
    this.applyBrush(cell.x, cell.y);
    this.renderCanvas();
    this.renderCurrentThumbnail();
  }

  onTouchMove(e: TouchEvent): void {
    e.preventDefault();
    if (!this.drawing || e.touches.length < 1) return;
    const cell = this.getCellFromTouch(e.touches[0]);
    if (!cell) return;

    if (this.activeTool === 'line' && this.lineStart) {
      this.previewGrid = this.cloneGrid(this.currentGrid);
      this.drawLine(this.previewGrid, this.lineStart.x, this.lineStart.y, cell.x, cell.y, this.fgColor);
      this.renderCanvas();
      return;
    }

    if (this.activeTool === 'rect' && this.rectStart) {
      this.previewGrid = this.cloneGrid(this.currentGrid);
      this.drawRect(this.previewGrid, this.rectStart.x, this.rectStart.y, cell.x, cell.y, this.fgColor);
      this.renderCanvas();
      return;
    }

    this.applyBrush(cell.x, cell.y);
    this.renderCanvas();
    this.renderCurrentThumbnail();
  }

  // ===== Brush application =====

  private applyBrush(x: number, y: number): void {
    if (x < 0 || x >= this.gridSize || y < 0 || y >= this.gridSize) return;
    if (this.activeTool === 'eraser') {
      this.currentGrid[y][x] = null;
    } else {
      this.currentGrid[y][x] = this.fgColor;
    }
  }

  // ===== Flood fill (BFS) =====

  private floodFill(startX: number, startY: number, fillColor: string): void {
    const grid = this.currentGrid;
    const targetColor = grid[startY][startX];
    if (targetColor === fillColor) return;

    const stack: [number, number][] = [[startX, startY]];
    const visited = new Set<string>();

    while (stack.length > 0) {
      const [cx, cy] = stack.pop()!;
      const key = `${cx},${cy}`;
      if (visited.has(key)) continue;
      if (cx < 0 || cx >= this.gridSize || cy < 0 || cy >= this.gridSize) continue;
      if (grid[cy][cx] !== targetColor) continue;

      visited.add(key);
      grid[cy][cx] = fillColor;

      stack.push([cx + 1, cy]);
      stack.push([cx - 1, cy]);
      stack.push([cx, cy + 1]);
      stack.push([cx, cy - 1]);
    }
  }

  // ===== Line drawing (Bresenham) =====

  private drawLine(grid: Grid, x0: number, y0: number, x1: number, y1: number, color: string): void {
    let dx = Math.abs(x1 - x0);
    let dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;

    let cx = x0;
    let cy = y0;

    while (true) {
      if (cx >= 0 && cx < this.gridSize && cy >= 0 && cy < this.gridSize) {
        grid[cy][cx] = color;
      }
      if (cx === x1 && cy === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        cx += sx;
      }
      if (e2 <= dx) {
        err += dx;
        cy += sy;
      }
    }
  }

  // ===== Rectangle drawing =====

  private drawRect(grid: Grid, x0: number, y0: number, x1: number, y1: number, color: string): void {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);

    for (let x = minX; x <= maxX; x++) {
      if (x >= 0 && x < this.gridSize) {
        if (minY >= 0 && minY < this.gridSize) grid[minY][x] = color;
        if (maxY >= 0 && maxY < this.gridSize) grid[maxY][x] = color;
      }
    }
    for (let y = minY; y <= maxY; y++) {
      if (y >= 0 && y < this.gridSize) {
        if (minX >= 0 && minX < this.gridSize) grid[y][minX] = color;
        if (maxX >= 0 && maxX < this.gridSize) grid[y][maxX] = color;
      }
    }
  }

  // ===== Undo =====

  private pushUndo(): void {
    this.undoStack.push(this.cloneGrid(this.currentGrid));
    if (this.undoStack.length > this.maxUndo) {
      this.undoStack.shift();
    }
  }

  undo(): void {
    if (this.undoStack.length === 0) return;
    this.currentGrid = this.undoStack.pop()!;
    this.renderCanvas();
    this.renderCurrentThumbnail();
  }

  // ===== Frame management =====

  addFrame(): void {
    this.frames.splice(this.currentFrameIndex + 1, 0, this.createEmptyGrid());
    this.currentFrameIndex++;
    this.undoStack = [];
    this.renderCanvas();
    // Thumbnails re-render after view updates
    setTimeout(() => this.renderAllThumbnails(), 0);
  }

  deleteFrame(): void {
    if (this.frames.length <= 1) return;
    this.frames.splice(this.currentFrameIndex, 1);
    if (this.currentFrameIndex >= this.frames.length) {
      this.currentFrameIndex = this.frames.length - 1;
    }
    this.undoStack = [];
    this.renderCanvas();
    setTimeout(() => this.renderAllThumbnails(), 0);
  }

  prevFrame(): void {
    if (this.currentFrameIndex > 0) {
      this.currentFrameIndex--;
      this.undoStack = [];
      this.renderCanvas();
    }
  }

  nextFrame(): void {
    if (this.currentFrameIndex < this.frames.length - 1) {
      this.currentFrameIndex++;
      this.undoStack = [];
      this.renderCanvas();
    }
  }

  selectFrame(index: number): void {
    this.currentFrameIndex = index;
    this.undoStack = [];
    this.renderCanvas();
  }

  // ===== Thumbnails =====

  private renderCurrentThumbnail(): void {
    setTimeout(() => {
      const refs = this.thumbRefs?.toArray();
      if (!refs || !refs[this.currentFrameIndex]) return;
      this.renderThumbnail(refs[this.currentFrameIndex].nativeElement, this.frames[this.currentFrameIndex]);
    }, 0);
  }

  renderAllThumbnails(): void {
    setTimeout(() => {
      const refs = this.thumbRefs?.toArray();
      if (!refs) return;
      for (let i = 0; i < refs.length && i < this.frames.length; i++) {
        this.renderThumbnail(refs[i].nativeElement, this.frames[i]);
      }
    }, 0);
  }

  private renderThumbnail(canvas: HTMLCanvasElement, grid: Grid): void {
    canvas.width = this.gridSize;
    canvas.height = this.gridSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, this.gridSize, this.gridSize);

    // Checkerboard
    for (let y = 0; y < this.gridSize; y++) {
      for (let x = 0; x < this.gridSize; x++) {
        const isLight = (x + y) % 2 === 0;
        ctx.fillStyle = isLight ? '#1a1a2a' : '#161626';
        ctx.fillRect(x, y, 1, 1);
      }
    }

    // Pixels
    for (let y = 0; y < this.gridSize; y++) {
      for (let x = 0; x < this.gridSize; x++) {
        const color = grid[y]?.[x];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  // ===== Export =====

  exportPng(): void {
    const exportSize = Math.max(this.gridSize * 16, 512);
    const pxSize = exportSize / this.gridSize;
    const offscreen = document.createElement('canvas');
    offscreen.width = exportSize;
    offscreen.height = exportSize;
    const ctx = offscreen.getContext('2d')!;

    const grid = this.currentGrid;
    for (let y = 0; y < this.gridSize; y++) {
      for (let x = 0; x < this.gridSize; x++) {
        const color = grid[y][x];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x * pxSize, y * pxSize, pxSize, pxSize);
        }
      }
    }

    this.downloadCanvas(offscreen, 'pixel-art.png');
  }

  openGallerySubmit(): void {
    const exportSize = Math.max(this.gridSize * 16, 512);
    const pxSize = exportSize / this.gridSize;
    const offscreen = document.createElement('canvas');
    offscreen.width = exportSize;
    offscreen.height = exportSize;
    const ctx = offscreen.getContext('2d')!;
    const grid = this.currentGrid;
    for (let y = 0; y < this.gridSize; y++) {
      for (let x = 0; x < this.gridSize; x++) {
        const color = grid[y][x];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x * pxSize, y * pxSize, pxSize, pxSize);
        }
      }
    }
    this.galleryImageData = offscreen.toDataURL('image/png');
    this.galleryOpen = true;
  }

  exportSpriteSheet(): void {
    const pxSize = 16;
    const frameW = this.gridSize * pxSize;
    const frameH = this.gridSize * pxSize;
    const totalWidth = frameW * this.frames.length;

    const offscreen = document.createElement('canvas');
    offscreen.width = totalWidth;
    offscreen.height = frameH;
    const ctx = offscreen.getContext('2d')!;

    for (let f = 0; f < this.frames.length; f++) {
      const grid = this.frames[f];
      const offsetX = f * frameW;
      for (let y = 0; y < this.gridSize; y++) {
        for (let x = 0; x < this.gridSize; x++) {
          const color = grid[y][x];
          if (color) {
            ctx.fillStyle = color;
            ctx.fillRect(offsetX + x * pxSize, y * pxSize, pxSize, pxSize);
          }
        }
      }
    }

    this.downloadCanvas(offscreen, 'sprite-sheet.png');
  }

  private downloadCanvas(canvas: HTMLCanvasElement, filename: string): void {
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }
}
