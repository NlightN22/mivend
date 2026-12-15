<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import { useActAsCustomer } from '../../composables/useActAsCustomer';
import { useOrderReadiness } from '../../composables/useOrderReadiness';
import { usePartnerOrderDialog } from '../../composables/usePartnerOrderDialog';
import type { PartnerRef } from '../../composables/usePartnerStructureDialog';
import OrderReadinessList from '../acting/OrderReadinessList.vue';
import PartnerPicker from './PartnerPicker.vue';

const props = defineProps<{ partner: PartnerRef | null }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const form = usePartnerOrderDialog(props.partner);
const { starting, error, start } = useActAsCustomer(
    () => form.counterparty.value?.counterpartyId ?? '',
    () => form.tradingPointId.value || null,
);
const readiness = useOrderReadiness(
    () => form.counterparty.value?.counterpartyId ?? null,
    () => form.tradingPointId.value || null,
);
watch(form.counterparty, () => (error.value = ''));

const pointOptions = computed(() => [
    { value: '', label: t('partnerOrder.noPoint') },
    ...form.points.value.map(p => ({ value: p.id, label: `${p.name} — ${p.address}` })),
]);

async function submit(): Promise<void> {
    if (!form.counterparty.value) return;
    await start();
    if (!error.value) emit('close');
}
</script>

<template>
    <MvModal
        :title="t('partnerOrder.title')"
        :close-label="t('partnerOrder.close')"
        @close="emit('close')"
    >
        <form class="order-dialog" novalidate @submit.prevent="submit">
            <p v-if="props.partner" class="order-dialog__chosen">{{ props.partner.name }}</p>
            <PartnerPicker
                v-else
                v-model="form.partner.value"
                :label="t('partnerOrder.partner')"
                exclude-id=""
            />

            <MvFormField v-if="form.partner.value" :label="t('partnerOrder.counterparty')">
                <p v-if="form.counterparty.value" class="order-dialog__chosen">
                    {{ form.counterparty.value.name }}
                    <MvButton
                        v-if="!form.single.value"
                        variant="secondary"
                        native-type="button"
                        @click="form.counterparty.value = null"
                        >{{ t('partnerOrder.change') }}</MvButton
                    >
                </p>
                <template v-else>
                    <MvInput
                        v-model="form.term.value"
                        :placeholder="t('partnerOrder.searchPlaceholder')"
                        @update:model-value="form.search"
                    />
                    <ul class="order-dialog__list">
                        <li
                            v-for="c in form.counterparties.value"
                            :key="c.counterpartyId"
                            class="order-dialog__row"
                        >
                            <span class="order-dialog__name">{{ c.name }}</span>
                            <span class="order-dialog__meta">{{ c.inn || '—' }}</span>
                            <MvButton native-type="button" @click="form.counterparty.value = c">{{
                                t('partnerOrder.choose')
                            }}</MvButton>
                        </li>
                    </ul>
                    <p
                        v-if="
                            !form.loading.value &&
                            !form.failed.value &&
                            !form.counterparties.value.length
                        "
                        class="order-dialog__meta"
                    >
                        {{ t('partnerOrder.noCounterparties') }}
                    </p>
                    <p
                        v-else-if="form.total.value > form.counterparties.value.length"
                        class="order-dialog__meta"
                    >
                        {{
                            t('partnerOrder.more', {
                                shown: form.counterparties.value.length,
                                total: form.total.value,
                            })
                        }}
                    </p>
                </template>
            </MvFormField>

            <MvFormField v-if="form.counterparty.value" :label="t('partnerOrder.point')">
                <MvSelect v-model="form.tradingPointId.value" :options="pointOptions" />
            </MvFormField>

            <OrderReadinessList v-if="form.counterparty.value" :readiness="readiness" />

            <MvNotice v-if="form.failed.value" variant="error">{{
                t('partnerOrder.loadFailed')
            }}</MvNotice>
            <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>

            <div class="order-dialog__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton
                    native-type="submit"
                    :disabled="!form.counterparty.value || starting || readiness.blocked.value"
                    >{{
                        t(starting ? 'orderDetail.actAsOpening' : 'partnerOrder.submit')
                    }}</MvButton
                >
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.order-dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.order-dialog__chosen {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.order-dialog__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.order-dialog__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.order-dialog__name {
    flex: 1 1 200px;
    min-width: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.order-dialog__meta {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.order-dialog__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
