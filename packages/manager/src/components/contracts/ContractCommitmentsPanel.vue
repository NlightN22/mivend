<script setup lang="ts">
import { onMounted, ref, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import type { CommitmentView } from '../../api/contractCommitments';
import type { ContractView } from '../../api/contracts';
import { categoriesByIds } from '../../api/commitmentCategories';
import { brandsByIds } from '../../api/territoryProduct';
import type { ContractCommitmentsState } from '../../composables/useContractCommitments';
import CommitmentCard from './CommitmentCard.vue';
import CommitmentDeactivateModal from './CommitmentDeactivateModal.vue';
import CommitmentFormModal from './CommitmentFormModal.vue';

const props = defineProps<{
    contract: ContractView;
    state: ContractCommitmentsState;
    canManage: boolean;
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();

const form = ref<{ commitment: CommitmentView | null } | null>(null);
const deactivating = ref<CommitmentView | null>(null);
const brandNames = ref<Record<string, string>>({});
const categoryNames = ref<Record<string, string>>({});

async function loadNames(
    pick: (c: CommitmentView) => string | null,
    lookup: (ids: string[]) => Promise<{ id: string; label: string }[]>,
    into: Ref<Record<string, string>>,
): Promise<void> {
    const ids = [...new Set(props.state.items.value.flatMap(c => pick(c) ?? []))];
    if (!ids.length) return;
    try {
        for (const o of await lookup(ids)) into.value[o.id] = o.label;
    } catch {
        into.value = {};
    }
}
const loadBrandNames = (): Promise<void> =>
    loadNames(c => c.brandManufacturerId, brandsByIds, brandNames);
const loadCategoryNames = (): Promise<void> =>
    loadNames(c => c.productCategoryId, categoriesByIds, categoryNames);
onMounted(() => void Promise.all([loadBrandNames(), loadCategoryNames()]));

async function saved(): Promise<void> {
    form.value = null;
    deactivating.value = null;
    await props.state.reload();
    void loadBrandNames();
    void loadCategoryNames();
    emit('changed');
}
const brandOf = (c: CommitmentView): string =>
    c.brandManufacturerId ? (brandNames.value[c.brandManufacturerId] ?? '') : '';
const categoryOf = (c: CommitmentView): string =>
    c.productCategoryId ? (categoryNames.value[c.productCategoryId] ?? '') : '';
</script>

<template>
    <MvPanel :title="t('contracts.commitments.title')">
        <template v-if="canManage && contract.isActive" #header-actions>
            <MvButton size="sm" data-testid="commitment-add" @click="form = { commitment: null }">{{
                t('contracts.commitments.add')
            }}</MvButton>
        </template>
        <MvSkeleton v-if="state.loading.value" height="90px" />
        <MvNotice v-else-if="state.failed.value" variant="warning" data-testid="commitments-failed">
            {{ t('contracts.commitments.failed') }}
            {{ t('contracts.commitments.state.UNAVAILABLE') }}
            <MvButton size="sm" variant="secondary" @click="state.reload()">{{
                t('contracts.card.retry')
            }}</MvButton>
        </MvNotice>
        <p v-else-if="!state.items.value.length" class="commitments__empty">
            {{ t('contracts.commitments.empty') }}
        </p>
        <div v-else class="commitments">
            <CommitmentCard
                v-for="c in state.items.value"
                :key="c.id"
                :commitment="c"
                :brand-name="brandOf(c)"
                :category-name="categoryOf(c)"
                :can-manage="canManage"
                @edit="form = { commitment: c }"
                @deactivate="deactivating = c"
            />
        </div>
        <CommitmentFormModal
            v-if="form"
            :contract="contract"
            :commitment="form.commitment"
            @close="form = null"
            @saved="saved"
        />
        <CommitmentDeactivateModal
            v-if="deactivating"
            :commitment="deactivating"
            @close="deactivating = null"
            @done="saved"
        />
    </MvPanel>
</template>

<style scoped>
.commitments {
    display: grid;
    gap: 12px;
}

.commitments__empty {
    margin: 0;
    color: var(--el-text-color-secondary);
}
</style>
