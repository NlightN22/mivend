import { computed, type ComputedRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../stores/auth';
import { permissionReason } from '../utils/permissionReason';

// Any one of the rights opens the action; `reason` is the text for a disabled control (MvPermissionButton).
export function usePermissionGate(...rights: string[]): {
    allowed: ComputedRef<boolean>;
    reason: ComputedRef<string>;
} {
    const auth = useAuthStore();
    const i18n = useI18n();
    return {
        allowed: computed(() => rights.some(right => auth.hasPermission(right))),
        reason: computed(() => permissionReason(i18n, rights)),
    };
}
