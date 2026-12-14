<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { MvButton } from '@mivend/ui-kit';
import { fetchPartner } from '../../api/partners';
import { useAuthStore } from '../../stores/auth';
import { newRebateAgreementLink } from '../../utils/relatedDocuments';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const router = useRouter();
const auth = useAuthStore();
const allowed = computed(() => auth.hasPermission('ManageRebateAgreement'));
const partner = ref<{ id: string; uuid: string } | null>(null);

watch(
    () => (allowed.value ? props.partnerId : ''),
    async id => {
        partner.value = null;
        if (!id) return;
        try {
            const card = await fetchPartner(id);
            if (card && id === props.partnerId) partner.value = { id: card.id, uuid: card.uuid };
        } catch (e) {
            console.warn('[special-terms] could not load the partner:', e);
        }
    },
    { immediate: true },
);

// A new tab, so what is typed in this form stays.
function open(): void {
    if (!partner.value) return;
    const { href } = router.resolve(newRebateAgreementLink(partner.value));
    window.open(href, '_blank', 'noopener');
}
</script>

<template>
    <div v-if="partner" class="rebate-offer">
        <MvButton variant="secondary" data-testid="special-terms-rebate-offer" @click="open">{{
            t('specialTerms.economics.offerRebate')
        }}</MvButton>
        <span class="rebate-offer__hint">{{ t('specialTerms.economics.offerRebateHint') }}</span>
    </div>
</template>

<style scoped>
.rebate-offer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
}

.rebate-offer__hint {
    font-size: 12px;
    color: var(--app-text-grey);
}
</style>
