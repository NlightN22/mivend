<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvModal, MvNotice } from '@mivend/ui-kit';
import type { TerritoryMemberItem } from '../../api/territories';

const props = defineProps<{ member: TerritoryMemberItem }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const visible = props.member.visibleCounterpartyCount ?? 0;
const hidden = props.member.hiddenCounterpartyCount ?? 0;
const more = visible - props.member.counterparties.length;
</script>

<template>
    <MvModal
        :title="t('territories.members.behind.title', { name: member.partnerName ?? '' })"
        :close-label="t('territories.closeDialog')"
        @close="emit('close')"
    >
        <div class="territory-behind">
            <p class="territory-behind__hint">
                {{ t('territories.members.behind.hint', { n: visible }) }}
            </p>
            <ul v-if="member.counterparties.length" class="territory-behind__list">
                <li v-for="c in member.counterparties" :key="c.id" class="territory-behind__row">
                    <RouterLink :to="`/customers/${c.id}`" class="territory-behind__name">{{
                        c.name
                    }}</RouterLink>
                    <span class="territory-behind__meta">{{
                        [c.erpId, c.inn ? t('territories.members.behind.inn', { inn: c.inn }) : '']
                            .filter(Boolean)
                            .join(' · ')
                    }}</span>
                </li>
            </ul>
            <MvNotice v-if="hidden > 0" variant="info">{{
                t('territories.members.behind.hidden', { n: hidden })
            }}</MvNotice>
            <MvNotice v-if="more > 0" variant="info">
                {{ t('territories.members.behind.more', { n: more }) }}
                <RouterLink :to="`/partners/${member.partnerId}`">{{
                    t('territories.members.behind.openPartner')
                }}</RouterLink>
            </MvNotice>
            <div class="territory-behind__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('territories.closeDialog')
                }}</MvButton>
            </div>
        </div>
    </MvModal>
</template>

<style scoped>
.territory-behind {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.territory-behind__hint {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.territory-behind__list {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 320px;
    overflow-y: auto;
}

.territory-behind__row {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    padding: 8px 0;
    border-bottom: 1px solid var(--app-border);
}

.territory-behind__name {
    flex: 1 1 200px;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.territory-behind__meta {
    color: var(--app-text-grey);
    font-size: 13px;
}

.territory-behind__actions {
    display: flex;
    justify-content: flex-end;
}
</style>
