<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFlagChip, MvNotice, MvPopover, MvSelect, MvStatusBadge } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import {
    fetchOrderContracts,
    setOrderContract,
    type OrderContractOption,
} from '../../api/reservation';
import type { ProblemTone } from '../../utils/problemTone';

const props = defineProps<{
    orderId: string;
    locked: boolean;
    blockedSkus: string[];
    blockedTone: ProblemTone;
    missingTone: ProblemTone;
}>();
const emit = defineEmits<{ changed: [] }>();

const { t } = useI18n();
const authStore = useAuthStore();
const options = ref<OrderContractOption[]>([]);
const saving = ref(false);
const error = ref('');

const selected = computed(() => options.value.find(o => o.isSelected) ?? null);
const hasRight = computed(() => authStore.hasPermission('UpdateOrder'));
const canChange = computed(() => hasRight.value && !props.locked);
const selectOptions = computed(() =>
    options.value.map(o => ({
        value: o.erpId,
        label: [o.name ?? o.erpId, o.organizationName, o.paymentKind].filter(Boolean).join(' · '),
    })),
);

async function load(): Promise<void> {
    try {
        options.value = await fetchOrderContracts(props.orderId);
    } catch (e) {
        error.value = e instanceof Error ? e.message : t('orderDetail.contract.loadFailed');
    }
}

async function change(contractId: string): Promise<void> {
    error.value = '';
    saving.value = true;
    try {
        options.value = await setOrderContract(props.orderId, contractId);
        emit('changed');
    } catch (e) {
        error.value = e instanceof Error ? e.message : t('orderDetail.contract.changeFailed');
    } finally {
        saving.value = false;
    }
}

watch(() => props.orderId, load, { immediate: true });
</script>

<template>
    <div class="order-contract">
        <MvNotice
            v-if="!options.length && !error"
            :variant="missingTone === 'danger' ? 'error' : 'warning'"
        >
            {{ t('orderDetail.contract.none') }}
        </MvNotice>
        <template v-else-if="options.length">
            <div class="order-contract__select">
                <MvSelect
                    :model-value="selected?.erpId ?? ''"
                    :options="selectOptions"
                    :disabled="!canChange || saving"
                    @update:model-value="change"
                />
                <span
                    v-if="!hasRight"
                    class="order-contract__note"
                    data-testid="contract-rights-note"
                    >{{ t('orderDetail.rights.contract') }}</span
                >
                <MvPopover v-if="blockedSkus.length">
                    <template #trigger>
                        <MvFlagChip
                            :tone="blockedTone"
                            :label="t('orderDetail.contract.showBlocked')"
                        />
                    </template>
                    {{ t('orderDetail.contract.blocked', { skus: blockedSkus.join(', ') }) }}
                </MvPopover>
            </div>
            <div class="order-contract__meta">
                <MvStatusBadge v-if="selected?.isMain" variant="info">{{
                    t('orderDetail.contract.main')
                }}</MvStatusBadge>
                <span v-if="locked" class="order-contract__hint">
                    {{ t('orderDetail.contract.locked') }}
                </span>
            </div>
        </template>
        <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>
    </div>
</template>

<style scoped>
.order-contract {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.order-contract__select {
    display: flex;
    align-items: center;
    gap: 6px;
}

.order-contract__meta {
    display: flex;
    align-items: center;
    gap: 10px;
}

.order-contract__note,
.order-contract__hint {
    font-size: 13px;
    color: var(--el-text-color-secondary);
}
</style>
