<script setup lang="ts">
import { computed, toRef } from 'vue';
import { portalSummary, portalUserRows } from '../../api/partnerPortalUsers';
import { usePartnerPortalUsers } from '../../composables/usePartnerPortalUsers';
import PartnerPortalStructure from './PartnerPortalStructure.vue';
import PartnerPortalSummary from './PartnerPortalSummary.vue';
import PartnerPortalUsers from './PartnerPortalUsers.vue';

const props = defineProps<{ partnerId: string; partnerName: string }>();
const state = usePartnerPortalUsers(toRef(props, 'partnerId'));
const rows = computed(() => portalUserRows(state.items.value));
const summary = computed(() => portalSummary(state.items.value, state.totalItems.value));
</script>

<template>
    <div class="portal-tab">
        <PartnerPortalSummary :summary="summary" />
        <PartnerPortalStructure
            :partner-name="partnerName"
            :counterparties="state.items.value"
            :total-counterparties="state.totalItems.value"
            :rows="rows"
            :users-total="summary.users"
        />
        <PartnerPortalUsers
            :partner-id="partnerId"
            :rows="rows"
            :counterparties="state.items.value"
            :users-total="summary.users"
            :failed="state.failed.value"
            :loading="state.loading.value"
            :has-more="state.items.value.length < state.totalItems.value"
            @reload="state.reload()"
            @load-more="state.loadMore()"
        />
    </div>
</template>

<style scoped>
.portal-tab {
    display: flex;
    flex-direction: column;
    gap: 16px;
}
</style>
