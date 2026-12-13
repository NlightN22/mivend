<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import { fetchCounterpartyNames } from '../../api/customers';
import type { CounterpartyOption } from '../../api/discounts';
import DiscountGrantForm from '../../components/discounts/DiscountGrantForm.vue';
import DiscountsList from '../../components/discounts/DiscountsList.vue';

// The register of special commercial terms: the portal's discount requests and grants led by the card fields. A card links here with `?counterparty=<id>` to start a new request for it.
const { t } = useI18n();
const route = useRoute();
const list = ref<InstanceType<typeof DiscountsList> | null>(null);
const showForm = ref(false);
const prefilled = ref<CounterpartyOption | null>(null);

onMounted(async () => {
    const id = typeof route.query.counterparty === 'string' ? route.query.counterparty : '';
    if (!id) return;
    const names = await fetchCounterpartyNames([id]);
    prefilled.value = { value: id, label: names.get(id) ?? id };
    showForm.value = true;
});

function handleSubmitted(): void {
    showForm.value = false;
    list.value?.reload();
}
</script>

<template>
    <div class="special-terms-page">
        <div>
            <div class="special-terms-page__breadcrumb">
                {{ t('specialTerms.page.breadcrumb') }}
            </div>
            <h1 class="special-terms-page__title">{{ t('specialTerms.page.title') }}</h1>
        </div>

        <MvPanel v-if="showForm" :title="t('specialTerms.page.createTitle')">
            <DiscountGrantForm
                :renew-from="null"
                :customer="prefilled"
                @submitted="handleSubmitted"
                @cancel="showForm = false"
            />
        </MvPanel>

        <DiscountsList ref="list" variant="special-terms" @new="showForm = true" />
    </div>
</template>

<style scoped>
.special-terms-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.special-terms-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.special-terms-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .special-terms-page__breadcrumb {
        display: none;
    }

    .special-terms-page__title {
        font-size: 22px;
    }
}
</style>
