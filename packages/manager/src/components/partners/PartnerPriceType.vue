<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel } from '@mivend/ui-kit';
import { fetchPartnerPriceType, type PartnerPriceTypeCard } from '../../api/partnerPriceType';
import PartnerPriceTypeDialog from './PartnerPriceTypeDialog.vue';

const props = defineProps<{ partnerId: string; canEdit: boolean }>();
const { t } = useI18n();
const card = ref<PartnerPriceTypeCard | null>(null);
const failed = ref(false);
const changing = ref(false);
let request = 0;

async function load(): Promise<void> {
    const mine = ++request;
    try {
        const loaded = await fetchPartnerPriceType(props.partnerId);
        if (mine === request) card.value = loaded;
        failed.value = false;
    } catch (e) {
        console.warn('[partners] could not load the price type:', e);
        if (mine === request) failed.value = true;
    }
}

watch(() => props.partnerId, load, { immediate: true });

function changed(): void {
    changing.value = false;
    load();
}
</script>

<template>
    <MvPanel>
        <div class="partner-price-type" data-testid="partner-price-type">
            <h2 class="partner-price-type__title">{{ t('partners.priceType.title') }}</h2>
            <MvNotice v-if="failed" variant="warning">{{
                t('partners.priceType.loadFailed')
            }}</MvNotice>
            <template v-else-if="card">
                <p class="partner-price-type__current">
                    <strong v-if="card.current">{{ card.current.name }}</strong>
                    <span v-else>{{ t('partners.priceType.unset') }}</span>
                </p>
                <p class="partner-price-type__hint">
                    {{
                        t(
                            card.current
                                ? 'partners.priceType.hintSet'
                                : 'partners.priceType.hintUnset',
                        )
                    }}
                </p>
                <MvButton :disabled="!canEdit" @click="changing = true">{{
                    t('partners.priceType.change')
                }}</MvButton>
                <p v-if="!canEdit" class="partner-price-type__hint">
                    {{ t('partners.priceType.needsRight') }}
                </p>
            </template>
            <PartnerPriceTypeDialog
                v-if="changing && card"
                :partner-id="partnerId"
                :current-id="card.current?.id ?? null"
                :options="card.options"
                @close="changing = false"
                @changed="changed"
            />
        </div>
    </MvPanel>
</template>

<style scoped>
.partner-price-type {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
    max-width: 640px;
}

.partner-price-type__title {
    margin: 0;
    font-size: 16px;
}

.partner-price-type__current {
    margin: 0;
}

.partner-price-type__hint {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
