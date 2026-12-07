import { inject, Injectable } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';

@Injectable({ providedIn: 'root' })
export class UiService {
  private readonly toasts = inject(ToastController);
  private readonly alerts = inject(AlertController);

  async toast(message: string, color: 'success' | 'danger' | 'medium' = 'success'): Promise<void> {
    const t = await this.toasts.create({ message, color, duration: 2000, position: 'bottom', cssClass: 'bt-toast' });
    await t.present();
  }

  async confirm(opts: { header: string; message?: string; okText?: string; destructive?: boolean }): Promise<boolean> {
    const a = await this.alerts.create({
      header: opts.header,
      message: opts.message,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: opts.okText ?? 'OK', role: opts.destructive ? 'destructive' : 'confirm' },
      ],
    });
    await a.present();
    const { role } = await a.onDidDismiss();
    return role === 'confirm' || role === 'destructive';
  }
}
