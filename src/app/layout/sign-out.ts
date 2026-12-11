import type { Router } from '@angular/router';

import type { SyncService } from '../core/cloud/sync.service';
import type { AuthService } from '../core/services/auth.service';
import type { UiService } from '../core/services/ui.service';

/** Signs out, after sending up what is still waiting. Asks first if some of it can't be sent. */
export async function signOut(auth: AuthService, sync: SyncService, ui: UiService, router: Router): Promise<void> {
  if (sync.enabled && sync.pending()) {
    await Promise.race([sync.now().catch(() => undefined), new Promise((r) => setTimeout(r, 8000))]);
    const left = sync.pending();
    if (left) {
      const ok = await ui.confirm({
        header: 'Some work is not on the server yet',
        message: `${left === 1 ? '1 record' : `${left} records`} changed on this device could not be sent. Signing out now deletes ${
          left === 1 ? 'it' : 'them'
        } for good.`,
        okText: 'Sign out and lose it',
        destructive: true,
      });
      if (!ok) return;
    }
  }
  if (!(await auth.logout())) await router.navigateByUrl('/login', { replaceUrl: true });
}
