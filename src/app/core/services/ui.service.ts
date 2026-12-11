import { inject, Injectable } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';

@Injectable({ providedIn: 'root' })
export class UiService {
  private readonly toasts = inject(ToastController);
  private readonly alerts = inject(AlertController);

  async toast(message: string, color: 'success' | 'danger' | 'medium' = 'success', duration = 2000): Promise<void> {
    const t = await this.toasts.create({ message, color, duration, position: 'bottom', cssClass: 'bt-toast' });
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

  /** Something to read and acknowledge; it does not go away by tapping beside it. */
  async notice(opts: { header: string; message: string; okText?: string }): Promise<void> {
    const a = await this.alerts.create({
      header: opts.header,
      message: opts.message,
      backdropDismiss: false,
      buttons: [{ text: opts.okText ?? 'OK', role: 'confirm' }],
    });
    await a.present();
    await a.onDidDismiss();
  }

  /** Asks for the password before something sensitive; null when cancelled or left empty. */
  async askPassword(opts: { header: string; message: string; okText: string }): Promise<string | null> {
    const a = await this.alerts.create({
      header: opts.header,
      message: opts.message,
      inputs: [
        {
          name: 'password',
          type: 'password',
          placeholder: 'Password',
          attributes: { autocomplete: 'current-password', 'aria-label': 'Password' },
        },
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: opts.okText, role: 'confirm' },
      ],
    });
    await a.present();
    const { role, data } = await a.onDidDismiss<{ values?: { password?: string } }>();
    return role === 'confirm' ? data?.values?.password || null : null;
  }
}
