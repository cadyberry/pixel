import { Component, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface ToolHint {
  text: string;
  target: string;       // CSS selector for the element to point at
  position?: 'top' | 'bottom' | 'left' | 'right'; // arrow direction
}

@Component({
  selector: 'app-tool-hints',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './tool-hints.component.html',
  styleUrl: './tool-hints.component.css'
})
export class ToolHintsComponent implements OnInit {
  @Input() toolName = '';
  @Input() hints: ToolHint[] = [];
  @Input() delay = 400;       // ms before showing
  @Input() duration = 3000;   // ms visible before fading

  visible = false;
  fading = false;
  positionedHints: { text: string; x: number; y: number; position: string }[] = [];

  private storageKey = '';

  ngOnInit() {
    this.storageKey = `hint_seen_${this.toolName}`;

    if (typeof localStorage !== 'undefined' && localStorage.getItem(this.storageKey)) {
      return;
    }

    setTimeout(() => this.show(), this.delay);
  }

  private show() {
    this.positionedHints = this.hints.map(hint => {
      const el = document.querySelector(hint.target);
      const pos = hint.position || 'bottom';
      let x = window.innerWidth / 2;
      let y = window.innerHeight / 2;

      if (el) {
        const rect = el.getBoundingClientRect();
        switch (pos) {
          case 'bottom':
            x = rect.left + rect.width / 2;
            y = rect.bottom + 12;
            break;
          case 'top':
            x = rect.left + rect.width / 2;
            y = rect.top - 12;
            break;
          case 'left':
            x = rect.left - 12;
            y = rect.top + rect.height / 2;
            break;
          case 'right':
            x = rect.right + 12;
            y = rect.top + rect.height / 2;
            break;
        }
      }

      return { text: hint.text, x, y, position: pos };
    });

    this.visible = true;

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.storageKey, '1');
    }

    setTimeout(() => {
      this.fading = true;
      setTimeout(() => {
        this.visible = false;
      }, 600);
    }, this.duration);
  }

  dismiss() {
    this.fading = true;
    setTimeout(() => {
      this.visible = false;
    }, 600);
  }
}
