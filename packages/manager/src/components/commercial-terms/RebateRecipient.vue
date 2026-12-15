<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvInput, MvNotice, useLatestRequest } from '@mivend/ui-kit';
import { fetchPartnerCounterparties } from '../../api/partners';
import type { RebateRecipient } from '../../api/rebateParties';

const TAKE = 8;

const props = defineProps<{
    partnerId: string | null;
    recipient: RebateRecipient | null;
    editable?: boolean;
    busy?: boolean;
}>();
const emit = defineEmits<{ choose: [counterpartyId: string] }>();
const { t } = useI18n();
const open = ref(false);
const term = ref('');
const found = ref<Array<{ counterpartyId: string; name: string; inn: string | null }>>([]);
const searched = ref(false);

const { run } = useLatestRequest(
    async (text: string) => {
        if (!props.partnerId) return [];
        try {
            const page = await fetchPartnerCounterparties(props.partnerId, TAKE, 0, text);
            return page.items;
        } catch (e) {
            console.warn('[commercial-terms] could not search the counterparties:', e);
            return [];
        }
    },
    items => {
        found.value = items;
        searched.value = true;
    },
);

function start(): void {
    open.value = true;
    term.value = '';
    searched.value = false;
    found.value = [];
    void run('');
}

function choose(counterpartyId: string): void {
    open.value = false;
    emit('choose', counterpartyId);
}
</script>

<template>
    <div class="rebate-recipient" data-testid="rebate-recipient">
        <p class="rebate-recipient__line">
            <span class="rebate-recipient__label">{{ t('rebateParties.recipient.label') }}:</span>
            <b>{{ recipient?.name ?? '—' }}</b>
            <MvButton
                v-if="editable && partnerId && !open"
                variant="secondary"
                native-type="button"
                :loading="busy"
                data-testid="rebate-recipient-change"
                @click="start"
                >{{ t(`rebateParties.recipient.${recipient ? 'change' : 'choose'}`) }}</MvButton
            >
        </p>
        <MvNotice v-if="!recipient" variant="warning">{{
            t('rebateParties.recipient.missing')
        }}</MvNotice>
        <MvNotice v-else-if="!recipient.linked" variant="warning">{{
            t('rebateParties.recipient.departed')
        }}</MvNotice>
        <div v-if="open" class="rebate-recipient__search">
            <MvInput
                v-model="term"
                :placeholder="t('rebateParties.recipient.search')"
                :aria-label="t('rebateParties.recipient.search')"
                @update:model-value="run(term.trim())"
            />
            <p v-if="searched && !found.length">{{ t('rebateParties.recipient.nothing') }}</p>
            <ul class="rebate-recipient__list">
                <li v-for="c in found" :key="c.counterpartyId" class="rebate-recipient__row">
                    <span class="rebate-recipient__name">{{ c.name }}</span>
                    <span class="rebate-recipient__label">{{ c.inn }}</span>
                    <MvButton native-type="button" @click="choose(c.counterpartyId)">{{
                        t('rebateParties.recipient.select')
                    }}</MvButton>
                </li>
            </ul>
            <MvButton variant="secondary" native-type="button" @click="open = false">{{
                t('rebateParties.recipient.cancel')
            }}</MvButton>
        </div>
    </div>
</template>

<style scoped>
.rebate-recipient {
    display: grid;
    gap: 8px;
    max-width: 720px;
}

.rebate-recipient__line,
.rebate-recipient__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin: 0;
}

.rebate-recipient__label {
    font-size: 13px;
    color: var(--app-text-grey);
}

.rebate-recipient__search {
    display: grid;
    justify-items: start;
    gap: 8px;
}

.rebate-recipient__list {
    list-style: none;
    margin: 0;
    padding: 0;
    width: 100%;
}

.rebate-recipient__row {
    padding: 6px 0;
}

.rebate-recipient__name {
    flex: 1;
}
</style>
