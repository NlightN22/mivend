<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvInDevelopment, MvNotice, MvPagination, MvPanel } from '@mivend/ui-kit';
import CounterpartyPicker from './CounterpartyPicker.vue';
import PartnerCounterpartyRow from './PartnerCounterpartyRow.vue';
import { usePartnerCounterparties } from '../../composables/usePartnerCounterparties';

const props = defineProps<{
    partnerId: string;
    canEdit: boolean;
    portalUsers: ReadonlyMap<string, number>;
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const state = usePartnerCounterparties(toRef(props, 'partnerId'));
const usersOf = computed(() => (id: string) => props.portalUsers.get(id));

async function add(id: string): Promise<void> {
    if (await state.link(id)) emit('changed');
}
async function remove(id: string): Promise<void> {
    if (await state.unlink(id)) emit('changed');
}
</script>

<template>
    <MvPanel>
        <h2 class="partner-cp__title">
            {{
                state.loaded.value
                    ? t('partners.counterparties.title', { n: state.totalItems.value })
                    : t('partners.counterparties.titleBare')
            }}
        </h2>
        <MvNotice v-if="state.error.value" variant="warning">{{ t(state.error.value) }}</MvNotice>
        <p v-if="!state.loading.value && !state.items.value.length" class="partner-cp__empty">
            {{ t('partners.counterparties.empty') }}
        </p>
        <div v-else class="partner-cp__table">
            <div class="partner-cp__head" aria-hidden="true">
                <span>{{ t('partners.view.structure.columns.counterparty') }}</span>
                <span>{{ t('partners.view.structure.columns.taxId') }}</span>
                <span class="partner-cp__marked"
                    >{{ t('partners.view.structure.columns.role') }}
                    <MvInDevelopment :badge="t('common.inDevelopment')" placeholder=""
                /></span>
                <span>{{ t('partners.view.structure.columns.users') }}</span>
                <span class="partner-cp__marked"
                    >{{ t('partners.view.structure.columns.contracts') }}
                    <MvInDevelopment :badge="t('common.inDevelopment')" placeholder=""
                /></span>
                <span>{{ t('partners.view.structure.columns.status') }}</span>
                <span v-if="canEdit" />
            </div>
            <ul class="partner-cp__list">
                <PartnerCounterpartyRow
                    :partner-id="partnerId"
                    v-for="c in state.items.value"
                    :key="c.counterpartyId"
                    :item="c"
                    :users="usersOf(c.counterpartyId)"
                    :can-edit="canEdit"
                    @remove="remove"
                />
            </ul>
        </div>
        <MvPagination
            v-if="state.totalItems.value > state.pageSize"
            v-model:page="state.page.value"
            :page-size="state.pageSize"
            :total="state.totalItems.value"
        />
        <CounterpartyPicker
            v-if="canEdit"
            class="partner-cp__add"
            :label="t('partners.counterparties.addLabel')"
            :action-label="t('partners.counterparties.add')"
            @pick="add($event.id)"
        />
    </MvPanel>
</template>

<style scoped>
.partner-cp__table {
    --cp-columns: minmax(160px, 2fr) 1.4fr 1fr 0.8fr 0.8fr 0.8fr auto;
}

.partner-cp__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.partner-cp__head {
    display: grid;
    grid-template-columns: var(--cp-columns);
    gap: 8px 12px;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--app-border);
    color: var(--app-text-grey);
    font-size: 13px;
    font-weight: 600;
}

.partner-cp__marked {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
}

.partner-cp__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.partner-cp__empty {
    color: var(--app-text-grey);
    font-size: 13px;
}

.partner-cp__add {
    margin-top: 16px;
}

@media (max-width: 800px) {
    .partner-cp__head {
        display: none;
    }

    .partner-cp__table {
        --cp-columns: 1fr 1fr;
    }
}
</style>
