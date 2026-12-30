<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvSelect } from '@mivend/ui-kit';
import { DELIVERY_METHOD_OPTIONS, type DeliveryMethod } from '../../api/deliveryMethods';
import { setOrderDelivery } from '../../api/orderDelivery';
import { useDeliverySites } from '../../composables/useDeliverySites';
import { useAuthStore } from '../../stores/auth';

const { t } = useI18n();
const authStore = useAuthStore();
const props = defineProps<{
    orderId: string;
    shippingCodes: string[];
    tradingPointId: string | null;
    deliveryAddress: string | null;
    counterpartyId: string | null;
    canEdit: boolean;
}>();
const emit = defineEmits<{ changed: [] }>();

const currentMethod = computed<DeliveryMethod>(() =>
    props.shippingCodes.includes('freight-delivery') ? 'courier' : 'pickup',
);
const method = ref<DeliveryMethod>(currentMethod.value);
const pointId = ref(props.tradingPointId ?? '');
const saving = ref(false);
const error = ref('');

const sites = useDeliverySites(
    () => props.counterpartyId,
    () => props.canEdit,
);
const usablePoints = computed(() =>
    sites.value.filter(s => s.point.isActive && s.point.customerStatus === 'active'),
);
const chosenForeign = computed(() =>
    usablePoints.value.find(s => s.point.id === pointId.value && !s.own),
);
const dirty = computed(
    () =>
        method.value !== currentMethod.value ||
        (method.value === 'courier' && pointId.value !== (props.tradingPointId ?? '')),
);
const hasRight = computed(() => authStore.hasPermission('UpdateOrder'));
const canSave = computed(
    () =>
        hasRight.value &&
        dirty.value &&
        !saving.value &&
        (method.value === 'pickup' || !!pointId.value),
);

watch(
    () => [currentMethod.value, props.tradingPointId],
    () => {
        method.value = currentMethod.value;
        pointId.value = props.tradingPointId ?? '';
    },
);

function chooseMethod(value: string): void {
    method.value = value === 'courier' ? 'courier' : 'pickup';
    if (method.value === 'courier' && !pointId.value)
        pointId.value = usablePoints.value[0]?.point.id ?? '';
}

async function save(): Promise<void> {
    saving.value = true;
    error.value = '';
    try {
        await setOrderDelivery(
            props.orderId,
            method.value,
            method.value === 'courier' ? pointId.value : null,
        );
        emit('changed');
    } catch (e) {
        error.value = e instanceof Error ? e.message : t('orderDetail.delivery.changeFailed');
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <div class="order-delivery">
        <p v-if="!canEdit" class="order-delivery__current">
            {{ t(`orderDetail.delivery.${currentMethod}`) }}
            <template v-if="deliveryAddress"> — {{ deliveryAddress }}</template>
        </p>
        <template v-else>
            <MvSelect
                :model-value="method"
                :options="[...DELIVERY_METHOD_OPTIONS]"
                :disabled="saving || !hasRight"
                @update:model-value="chooseMethod"
            />
            <MvSelect
                v-if="method === 'courier'"
                :model-value="pointId"
                :options="
                    usablePoints.map(s => ({
                        value: s.point.id,
                        label: s.own
                            ? `${s.point.name} — ${s.point.address}`
                            : t('orderDetail.delivery.siteOf', {
                                  site: `${s.point.name} — ${s.point.address}`,
                                  counterparty: s.counterpartyName,
                              }),
                    }))
                "
                :disabled="saving || !hasRight"
                @update:model-value="pointId = $event"
            />
            <MvNotice v-if="chosenForeign" variant="warning" data-testid="delivery-foreign-site">{{
                t('orderDetail.delivery.foreignSite', {
                    counterparty: chosenForeign.counterpartyName,
                })
            }}</MvNotice>
            <MvButton :disabled="!canSave" @click="save">{{
                t('orderDetail.delivery.save')
            }}</MvButton>
            <span v-if="!hasRight" data-testid="delivery-rights-note">{{
                t('orderDetail.rights.delivery')
            }}</span>
        </template>
        <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>
    </div>
</template>

<style scoped>
.order-delivery {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: flex-start;
}

.order-delivery__current {
    margin: 0;
    font-weight: 700;
}
</style>
