<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import RebateScopeSection from './RebateScopeSection.vue';

// Barred conditions stay mounted, and visible while some are saved, so they can be cleared.
defineProps<{ ownerUuid?: string; barred?: boolean }>();
const { t } = useI18n();
const goods = ref<InstanceType<typeof RebateScopeSection> | null>(null);
const counterparties = ref<InstanceType<typeof RebateScopeSection> | null>(null);
const opened = ref(false);

function check(): boolean {
    const results = [goods.value?.check() ?? true, counterparties.value?.check() ?? true];
    const fine = results.every(Boolean);
    if (!fine) opened.value = true;
    return fine;
}

// Saved one after another: both take the lock of the same agreement.
async function save(uuid: string): Promise<boolean> {
    const fine =
        ((await goods.value?.save(uuid)) ?? true) &&
        ((await counterparties.value?.save(uuid)) ?? true);
    if (!fine) opened.value = true;
    return fine;
}

const state = computed(() => ({
    goods: !!goods.value?.chosen,
    counterparties: !!counterparties.value?.chosen,
}));

defineExpose({ check, save, state });
</script>

<template>
    <details
        v-show="!barred || state.goods || state.counterparties"
        class="agreement-scopes"
        :open="opened"
        data-testid="agreement-scopes"
        @toggle="opened = ($event.target as HTMLDetailsElement).open"
    >
        <summary>
            {{ t('rebateTerms.scope.goods') }} / {{ t('rebateTerms.scope.counterparties') }}
        </summary>
        <div class="agreement-scopes__body">
            <MvNotice variant="info">{{ t('rebateTerms.scope.accrued') }}</MvNotice>
            <RebateScopeSection
                ref="goods"
                :title="t('rebateTerms.scope.goods')"
                subject-type="product"
                owner-type="rebate-agreement"
                :owner-uuid="ownerUuid"
                purpose="goods"
            />
            <RebateScopeSection
                ref="counterparties"
                :title="t('rebateTerms.scope.counterparties')"
                subject-type="counterparty"
                owner-type="rebate-agreement"
                :owner-uuid="ownerUuid"
                purpose="counterparties"
            />
        </div>
    </details>
</template>

<style scoped>
.agreement-scopes summary {
    cursor: pointer;
    font-weight: 600;
}

.agreement-scopes__body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    margin-top: 12px;
}
</style>
