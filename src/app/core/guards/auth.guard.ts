import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';

import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isSignedIn() || inject(Router).createUrlTree(['/login']);
};

/** Pages for the owner and office staff; a technician is taken to their jobs instead. */
export const officeGuard: CanActivateFn = () =>
  inject(AuthService).isOffice() || inject(Router).createUrlTree(['/jobs']);

/** Staff sign-ins exist only with a server, and only the owner manages them. */
export const cloudOwnerGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return (auth.isCloud && auth.isOwner()) || inject(Router).createUrlTree(['/settings']);
};
