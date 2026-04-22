import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

export interface Notification {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning' | 'confirm';
  duration?: number;
  onConfirm?: () => void;
  onCancel?: () => void;
}

@Injectable({
  providedIn: 'root'
})
export class NotificationService {
  private notificationSubject = new Subject<Notification>();
  public notifications$ = this.notificationSubject.asObservable();
  private notificationId = 0;

  show(message: string, type: 'success' | 'error' | 'info' | 'warning' = 'info', duration: number = 3000) {
    const notification: Notification = {
      id: ++this.notificationId,
      message,
      type,
      duration
    };
    this.notificationSubject.next(notification);
  }

  success(message: string, duration?: number) {
    this.show(message, 'success', duration);
  }

  error(message: string, duration?: number) {
    this.show(message, 'error', duration);
  }

  info(message: string, duration?: number) {
    this.show(message, 'info', duration);
  }

  warning(message: string, duration?: number) {
    this.show(message, 'warning', duration);
  }

  confirm(message: string, onConfirm: () => void, onCancel?: () => void): Promise<boolean> {
    return new Promise((resolve) => {
      const notification: Notification = {
        id: ++this.notificationId,
        message,
        type: 'confirm',
        duration: 0, // No auto-dismiss
        onConfirm: () => {
          onConfirm();
          resolve(true);
        },
        onCancel: () => {
          if (onCancel) onCancel();
          resolve(false);
        }
      };
      this.notificationSubject.next(notification);
    });
  }
}
