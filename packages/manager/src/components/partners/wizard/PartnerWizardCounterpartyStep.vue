<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice } from '@mivend/ui-kit';
import { useDebouncedSearch } from '../../../composables/useDebouncedSearch';
import { searchPartnerCandidates, type PartnerCandidate } from '../../../api/partnerCandidates';
import { reasonKey } from '../../../api/taxIdDefects';

defineProps<{ picked: PartnerCandidate | null; error?: string }>();
const emit = defineEmits<{ pick: [candidate: PartnerCandidate]; clear: [] }>();
const { t } = useI18n();
const search = useDebouncedSearch<PartnerCandidate[]>(searchPartnerCandidates, []);

function pick(candidate: PartnerCandidate): void {
    emit('pick', candidate);
    search.term.value = '';
}
</script>

<template>
    <div class="wizard-cp" data-field="counterparty">
        <MvNotice variant="info">{{ t('partners.wizard.counterparty.erpHint') }}</MvNotice>
        <div v-if="picked" class="wizard-cp__picked">
            <div>
                <strong>{{ picked.name }}</strong>
                <span class="wizard-cp__meta">
                    {{ t('partners.counterparties.inn') }} {{ picked.inn || '—' }}
                </span>
            </div>
            <MvButton variant="secondary" native-type="button" @click="emit('clear')">{{
                t('partners.form.changeCounterparty')
            }}</MvButton>
        </div>
        <MvFormField v-else :label="t('partners.form.counterparty')" required :error="error">
            <MvInput
                v-model="search.term.value"
                :placeholder="t('partners.counterparties.addPlaceholder')"
            />
        </MvFormField>
        <p
            v-if="
                !picked &&
                search.term.value.trim() &&
                !search.loading.value &&
                !search.results.value.length
            "
            class="wizard-cp__meta"
        >
            {{ t('partners.wizard.counterparty.noMatches') }}
        </p>
        <ul v-if="!picked" class="wizard-cp__list">
            <li v-for="c in search.results.value" :key="c.counterpartyId" class="wizard-cp__row">
                <span class="wizard-cp__name">{{ c.name }}</span>
                <span class="wizard-cp__meta">{{ c.inn || '—' }}</span>
                <span v-if="c.linked" class="wizard-cp__problem">
                    <template v-if="c.partnerId">
                        {{ t('partners.wizard.counterparty.alreadyLinked') }}
                        <RouterLink :to="`/partners/${c.partnerId}`"
                            >{{ c.partnerNumber }} {{ c.partnerName }}</RouterLink
                        >
                    </template>
                    <template v-else>{{ t('partners.wizard.counterparty.linkedHidden') }}</template>
                </span>
                <span v-else-if="c.taxIdDefect" class="wizard-cp__problem">
                    {{ t('partners.wizard.counterparty.taxIdBad') }}:
                    {{ t(reasonKey(c.taxIdDefect)) }}
                </span>
                <span v-else class="wizard-cp__meta">{{
                    t('partners.wizard.counterparty.taxIdOk')
                }}</span>
                <MvButton
                    native-type="button"
                    :disabled="c.linked || Boolean(c.taxIdDefect)"
                    @click="pick(c)"
                    >{{ t('partners.form.choose') }}</MvButton
                >
            </li>
        </ul>
    </div>
</template>

<style scoped>
.wizard-cp {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.wizard-cp__picked {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
}

.wizard-cp__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.wizard-cp__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.wizard-cp__name {
    flex: 1 1 220px;
    font-weight: 600;
}

.wizard-cp__meta {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-left: 8px;
}

.wizard-cp__problem {
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
