import {
  Component,
  OnInit,
  OnDestroy,
  ViewChild,
  ElementRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToolHintsComponent } from '../../components/tool-hints/tool-hints.component';

@Component({
  selector: 'app-ascii-converter',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ToolHintsComponent],
  templateUrl: './ascii-converter.component.html',
  styleUrl: './ascii-converter.component.css',
})
export class AsciiConverterComponent implements OnInit, OnDestroy {
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;
  @ViewChild('hiddenCanvas') hiddenCanvas!: ElementRef<HTMLCanvasElement>;

  // Controls
  outputWidth = 100;
  fontSize = 10;
  invert = false;

  // State
  imagePreviewUrl: string | null = null;
  asciiOutput = '';
  isDragOver = false;

  private loadedImage: HTMLImageElement | null = null;

  galleryImageData = '';
  galleryOpen = false;

  private readonly charRamp = ' .:-=+*#%@';

  ngOnInit(): void {
    document.body.classList.add('paint-active');
  }

  ngOnDestroy(): void {
    document.body.classList.remove('paint-active');
    if (this.imagePreviewUrl) {
      URL.revokeObjectURL(this.imagePreviewUrl);
    }
  }

  // --- Drag and Drop ---

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;

    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.handleFile(files[0]);
    }
  }

  onClickUpload(): void {
    this.fileInput.nativeElement.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleFile(input.files[0]);
    }
  }

  // --- File handling ---

  private handleFile(file: File): void {
    if (!file.type.startsWith('image/')) {
      return;
    }

    // Revoke old URL
    if (this.imagePreviewUrl) {
      URL.revokeObjectURL(this.imagePreviewUrl);
    }

    this.imagePreviewUrl = URL.createObjectURL(file);

    const img = new Image();
    img.onload = () => {
      this.loadedImage = img;
      this.convertToAscii();
    };
    img.src = this.imagePreviewUrl;
  }

  // --- Conversion ---

  onSettingsChange(): void {
    if (this.loadedImage) {
      this.convertToAscii();
    }
  }

  private convertToAscii(): void {
    const img = this.loadedImage;
    if (!img) return;

    const canvas = this.hiddenCanvas.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cols = this.outputWidth;
    // Character cells are roughly twice as tall as wide in monospace
    const aspectRatio = img.height / img.width;
    const rows = Math.round(cols * aspectRatio * 0.45);

    canvas.width = cols;
    canvas.height = rows;

    ctx.drawImage(img, 0, 0, cols, rows);
    const imageData = ctx.getImageData(0, 0, cols, rows);
    const pixels = imageData.data;

    const ramp = this.charRamp;
    const rampLen = ramp.length;
    let output = '';

    for (let y = 0; y < rows; y++) {
      let line = '';
      for (let x = 0; x < cols; x++) {
        const i = (y * cols + x) * 4;
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const a = pixels[i + 3];

        // Luminance (perceived brightness)
        let brightness = (0.299 * r + 0.587 * g + 0.114 * b) * (a / 255);

        if (this.invert) {
          brightness = 255 - brightness;
        }

        const charIndex = Math.min(
          Math.floor((brightness / 255) * rampLen),
          rampLen - 1
        );
        line += ramp[charIndex];
      }
      output += line + '\n';
    }

    this.asciiOutput = output;
  }

  // --- Actions ---

  copyToClipboard(): void {
    if (!this.asciiOutput) return;
    navigator.clipboard.writeText(this.asciiOutput);
  }

  downloadAsTxt(): void {
    if (!this.asciiOutput) return;
    const blob = new Blob([this.asciiOutput], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ascii-art.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  openGallerySubmit(): void {
    if (this.imagePreviewUrl) {
      this.galleryImageData = this.imagePreviewUrl;
    } else {
      this.galleryImageData = this.hiddenCanvas.nativeElement.toDataURL('image/png');
    }
    this.galleryOpen = true;
  }
}
