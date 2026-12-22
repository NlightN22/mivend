<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { MvPermissionButton } from '@mivend/ui-kit';
import { fetchPartnerCandidate } from '../../api/partnerCandidates';
import { usePermissionGate } from '../../composables/usePermissionGate';

const props = defineProps<{ counterpartyId: string }>();
const { t } = useI18n();
const router = useRouter();
const gate = usePermissionGate('EditPartners', 'CreatePartner');
const offered = ref(false);

onMounted(() => {
    fetchPartnerCandidate(props.counterpartyId)
        .then(found => {
            offered.value = Boolean(found && !found.linked && !found.taxIdDefect);
        })
        .catch(e => console.warn('[partners] could not check the counterparty partner:', e));
});

function create(): void {
    void router.push({ path: '/partners/new', query: { counterpartyId: props.counterpartyId } });
}
</script>

<template>
    <MvPermissionButton
        v-if="offered"
        size="sm"
        :allowed="gate.allowed.value"
        :reason="gate.reason.value"
        data-testid="create-partner-link"
        @click="create"
        >{{ t('partners.wizard.fromCounterparty') }}</MvPermissionButton
    >
</template>
