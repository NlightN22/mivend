<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { MvButton, MvNotice, MvPanel, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import {
    fetchPartnerCommitmentList,
    type PartnerCommitmentHeader,
} from '../../../api/partnerCommitmentTree';
import { useAuthStore } from '../../../stores/auth';
import { formatCommitmentValue, formatTerm } from '../../contracts/contractFormat';
import CommitmentHeaderModal from './CommitmentHeaderModal.vue';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const router = useRouter();
const canManage = useAuthStore().hasPermission('ManageContracts');

const items = ref<PartnerCommitmentHeader[]>([]);
const loading = ref(true);
const failed = ref(false);
const creating = ref(false);

async function load(): Promise<void> {
    loading.value = true;
    failed.value = false;
    try {
        items.value = await fetchPartnerCommitmentList(props.partnerId);
    } catch (e) {
        console.warn('[partner commitment] could not load the list:', e);
        failed.value = true;
    } finally {
        loading.value = false;
    }
}
onMounted(load);

const linkOf = (id: string): string => `/partners/${props.partnerId}/commitments/${id}`;
function created(id: string): void {
    creating.value = false;
    void router.push(linkOf(id));
}
</script>

<template>
    <MvPanel :title="t('partnerCommitmentTree.title')" data-testid="partner-commitments-panel">
        <template v-if="canManage" #header-actions>
            <MvButton size="sm" data-testid="partner-commitment-add" @click="creating = true">{{
                t('partnerCommitmentTree.action.create')
            }}</MvButton>
        </template>
        <MvSkeleton v-if="loading" height="60px" />
        <MvNotice v-else-if="failed" variant="warning">
            {{ t('partnerCommitmentTree.loadFailed') }}
            <MvButton size="sm" variant="secondary" @click="load">{{
                t('partnerCommitmentTree.action.retry')
            }}</MvButton>
        </MvNotice>
        <p v-else-if="!items.length" class="list__empty">{{ t('partnerCommitmentTree.empty') }}</p>
        <ul v-else class="list">
            <li v-for="c in items" :key="c.id" class="list__row">
                <RouterLink :to="linkOf(c.id)">
                    {{ t('partnerCommitmentTree.number', { number: c.number }) }}
                </RouterLink>
                <span>{{ formatCommitmentValue(c.target, c.kind, c.currency ?? null) }}</span>
                <span>{{ formatTerm(c.validFrom, c.validTo) }}</span>
                <MvStatusBadge :variant="c.status === 'effective' ? 'success' : 'neutral'">{{
                    t(`partnerCommitmentTree.status.${c.status}`)
                }}</MvStatusBadge>
                <MvStatusBadge
                    v-if="c.warnings?.underDistributed || c.warnings?.overlapsNumbers.length"
                    variant="warning"
                    >{{ t('partnerCommitmentTree.warning.needsAction') }}</MvStatusBadge
                >
            </li>
        </ul>
        <CommitmentHeaderModal
            v-if="creating"
            :partner-id="partnerId"
            :commitment="null"
            @close="creating = false"
            @saved="created"
        />
    </MvPanel>
</template>

<style scoped>
.list {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.list__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 20px;
}

.list__empty {
    margin: 0;
    color: var(--el-text-color-secondary);
}
</style>
