<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { fetchPartnerOwner, type PartnerOwnerCard } from '../../api/partnerOwner';
import type { PartnerCardData } from '../../api/partners';
import PartnerOwnerDialog from './PartnerOwnerDialog.vue';
import PartnerOwnerHistory from './PartnerOwnerHistory.vue';

const props = defineProps<{ partner: PartnerCardData; canEdit: boolean }>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const card = ref<PartnerOwnerCard | null>(null);
const failed = ref(false);
const changing = ref(false);
const showHistory = ref(false);
let request = 0;

async function load(): Promise<void> {
    const mine = ++request;
    try {
        const loaded = await fetchPartnerOwner(props.partner.id);
        if (mine === request) card.value = loaded;
        failed.value = false;
    } catch (e) {
        console.warn('[partners] could not load the account owner:', e);
        if (mine === request) failed.value = true;
    }
}

watch(() => props.partner.id, load, { immediate: true });

function changed(): void {
    changing.value = false;
    load();
    emit('saved');
}
</script>

<template>
    <MvPanel>
        <div class="partner-responsible" data-testid="partner-owner">
            <h2 class="partner-responsible__title">{{ t('partners.responsible.title') }}</h2>
            <MvNotice v-if="failed" variant="warning">{{
                t('partners.owner.loadFailed')
            }}</MvNotice>
            <template v-else-if="card">
                <p class="partner-responsible__current">
                    <strong v-if="card.ownerName">{{ card.ownerName }}</strong>
                    <MvStatusBadge v-else variant="warning">{{
                        t(card.source ? 'partners.owner.vacant' : 'partners.responsible.none')
                    }}</MvStatusBadge>
                </p>
                <p v-if="card.source === 'override'" class="partner-responsible__source">
                    {{
                        t('partners.owner.fromOverride', {
                            position: card.positionName,
                            date: formatDate(card.since ?? ''),
                        })
                    }}
                </p>
                <p v-else-if="card.source === 'territory'" class="partner-responsible__source">
                    {{ t('partners.owner.fromTerritory', { name: card.territoryName }) }}
                </p>
                <MvStatusBadge variant="neutral" data-testid="partner-owner-scope">{{
                    t(`partners.owner.via.${card.visibleVia}`)
                }}</MvStatusBadge>
                <div class="partner-responsible__edit">
                    <MvButton v-if="canEdit" @click="changing = true">{{
                        t('partners.owner.change')
                    }}</MvButton>
                    <MvButton
                        v-if="card.history.length"
                        variant="secondary"
                        @click="showHistory = !showHistory"
                        >{{
                            t(showHistory ? 'partners.owner.hideHistory' : 'partners.owner.history')
                        }}</MvButton
                    >
                </div>
                <PartnerOwnerHistory v-if="showHistory" :history="card.history" />
            </template>
            <PartnerOwnerDialog
                v-if="changing && card"
                :partner-id="partner.id"
                :current-id="card.ownerAdministratorId"
                :has-override="card.source === 'override'"
                @close="changing = false"
                @changed="changed"
            />
        </div>
    </MvPanel>
</template>

<style scoped>
.partner-responsible {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
    max-width: 640px;
}

.partner-responsible__title {
    margin: 0;
    font-size: 16px;
}

.partner-responsible__current,
.partner-responsible__source {
    margin: 0;
}

.partner-responsible__edit {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}
</style>
