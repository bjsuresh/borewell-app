import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonInput, IonNote } from '@ionic/angular';

import { environment } from '../../../environments/environment';
import { DbService } from '../../core/data/db.service';
import { AuthService, DEMO_PIN } from '../../core/services/auth.service';
import { BrandMarkComponent } from '../../layout/brand-mark.component';

@Component({
  selector: 'app-login-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IonContent, IonInput, IonButton, IonNote, BrandMarkComponent],
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly company = inject(DbService).settings().company;

  protected readonly appName = environment.appName;
  protected readonly tagline = environment.tagline;
  protected readonly demoPin = DEMO_PIN;
  protected readonly error = signal('');

  protected phone = this.company.phone;
  protected pin = '';

  protected submit(): void {
    if (!this.auth.login(this.phone.trim(), this.pin, this.company.owner || 'Owner')) {
      this.error.set('That PIN is not right. Try again.');
      return;
    }
    this.error.set('');
    this.pin = '';
    void this.router.navigateByUrl('/dashboard', { replaceUrl: true });
  }
}
