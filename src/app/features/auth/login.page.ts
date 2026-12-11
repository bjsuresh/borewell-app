import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonInput, IonInputPasswordToggle, IonNote, IonSpinner } from '@ionic/angular';

import { environment } from '../../../environments/environment';
import { ApiError, ApiService } from '../../core/cloud/api.service';
import type { CloudSession } from '../../core/cloud/workspace';
import { DbService } from '../../core/data/db.service';
import { AuthService, DEMO_PIN } from '../../core/services/auth.service';
import { UiService } from '../../core/services/ui.service';
import { BrandMarkComponent } from '../../layout/brand-mark.component';

/**
 * pin: no server, guarded by a PIN. The rest talk to the server:
 * sign in, create a company, reset a password, replace the password the owner
 * handed out, and write down the recovery code.
 */
type Step = 'pin' | 'signin' | 'signup' | 'recover' | 'change' | 'code';

@Component({
  selector: 'app-login-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    NgTemplateOutlet,
    IonContent,
    IonInput,
    IonInputPasswordToggle,
    IonButton,
    IonNote,
    IonSpinner,
    BrandMarkComponent,
  ],
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);
  protected readonly company = inject(DbService).settings().company;

  protected readonly appName = environment.appName;
  protected readonly tagline = environment.tagline;
  protected readonly demoPin = DEMO_PIN;

  protected readonly step = signal<Step>(this.auth.isCloud ? 'signin' : 'pin');
  protected readonly error = signal(
    this.auth.wasExpired ? 'Please sign in again. Work you had not sent yet is still on this device.' : '',
  );
  protected readonly busy = signal(false);
  /** The server is taking its time: on a free plan it sleeps when unused. */
  protected readonly slow = signal(false);
  protected readonly codeNeeded = signal(false);
  protected readonly recoveryCode = signal('');

  protected phone = this.auth.isCloud ? '' : this.company.phone;
  protected pin = '';
  protected password = '';
  protected newPassword = '';
  protected name = '';
  protected companyName = '';
  protected signupCode = '';
  protected code = '';

  private session?: CloudSession;

  constructor() {
    if (!this.auth.isCloud) return;
    // Also wakes a sleeping server while the person is still typing.
    this.api
      .health()
      .then((h) => this.codeNeeded.set(h.signupCodeRequired))
      .catch(() => undefined);
  }

  protected go(step: Step): void {
    this.error.set('');
    this.password = '';
    this.newPassword = '';
    this.step.set(step);
  }

  protected submitPin(): void {
    if (!this.auth.login(this.phone.trim(), this.pin, this.company.owner || 'Owner')) {
      this.error.set('That PIN is not right. Try again.');
      return;
    }
    this.error.set('');
    this.pin = '';
    void this.router.navigateByUrl('/dashboard', { replaceUrl: true });
  }

  protected signIn(): Promise<void> {
    return this.attempt(async () => {
      const session = await this.api.signIn(this.phone, this.password);
      if (!session.user.mustChangePassword) return this.auth.enter(session);
      this.session = session;
      this.api.useToken(session.token);
      this.step.set('change');
    });
  }

  protected signUp(): Promise<void> {
    return this.attempt(async () => {
      const made = await this.api.signUp({
        company: this.companyName,
        name: this.name,
        phone: this.phone,
        password: this.password,
        signupCode: this.signupCode || undefined,
      });
      this.showCode(made, made.recoveryCode);
    });
  }

  protected recover(): Promise<void> {
    return this.attempt(async () => {
      const back = await this.api.recover(this.phone, this.code, this.newPassword);
      this.showCode(back, back.recoveryCode);
    });
  }

  protected changePassword(): Promise<void> {
    return this.attempt(async () => {
      await this.api.changePassword(this.password, this.newPassword);
      const { token, user } = this.session!;
      this.auth.enter({ token, user: { ...user, mustChangePassword: false } });
    });
  }

  protected finish(): void {
    if (this.session) this.auth.enter(this.session);
  }

  protected async copyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.recoveryCode());
      await this.ui.toast('Copied. Keep it somewhere other than this phone.');
    } catch {
      await this.ui.toast('Could not copy. Please write it down.', 'danger');
    }
  }

  protected startDemo(): void {
    this.auth.startDemo();
  }

  private showCode(session: CloudSession, code: string): void {
    this.session = session;
    this.recoveryCode.set(code);
    this.step.set('code');
  }

  private async attempt(work: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const slow = setTimeout(() => this.slow.set(true), 4000);
    try {
      await work();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'bad_signup_code') this.codeNeeded.set(true);
      this.error.set(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      clearTimeout(slow);
      this.slow.set(false);
      this.busy.set(false);
    }
  }
}
