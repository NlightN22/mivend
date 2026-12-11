<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { fetchPartnerCandidate } from '../../api/partnerCandidates';

const props = defineProps<{ counterpartyId: string }>();
const { t } = useI18n();
const offered = ref(false);

onMounted(() => {
    fetchPartnerCandidate(props.counterpartyId)
        .then(found => {
            offered.value = Boolean(found && !found.linked && !found.taxIdDefect);
        })
        .catch(e => console.warn('[partners] could not check the counterparty partner:', e));
});
</script>

<template>
    <RouterLink
        v-if="offered"
        :to="{ path: '/partners/new', query: { counterpartyId } }"
        class="create-partner-link"
        >{{ t('partners.wizard.fromCounterparty') }}</RouterLink
    >
</template>

<style scoped>
.create-partner-link {
    font-size: 13px;
}
</style>
