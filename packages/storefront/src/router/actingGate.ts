import { useActingStore } from '../stores/acting';

const ACCOUNT_SECURITY_PATHS = [
    '/set-password',
    '/confirm-email',
    '/verify',
    '/two-factor-recovery',
];

// Account security belongs to the person; an acting session has no credentials to set or confirm.
export function actingRedirect(path: string): string | null {
    if (!useActingStore().isActing) return null;
    return ACCOUNT_SECURITY_PATHS.includes(path) ? '/' : null;
}
