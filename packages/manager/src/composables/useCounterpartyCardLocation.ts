import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { counterpartyCardPath, readablePartner, type CardPartner } from '../utils/counterpartyCard';

export function useCounterpartyCardLocation(): {
    partnerOf: (current: Parameters<typeof readablePartner>[0]) => CardPartner | null;
    moveTo: (counterpartyId: string, partner: CardPartner | null) => Promise<void>;
} {
    const router = useRouter();
    const authStore = useAuthStore();
    return {
        partnerOf: current => readablePartner(current, authStore.hasPermission('ReadPartners')),
        async moveTo(counterpartyId, partner) {
            const path = counterpartyCardPath(counterpartyId, partner?.id);
            const { path: currentPath, query, hash } = router.currentRoute.value;
            if (path !== currentPath) await router.replace({ path, query, hash });
        },
    };
}
