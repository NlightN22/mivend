<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MvPanel } from '@mivend/ui-kit';
import {
    conditionsFromQuery,
    conditionsToQuery,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { fetchChangeJournal } from '../../api/changeJournal';
import { fetchManagerOptions, type ManagerOption } from '../../api/orders';
import { useChangeJournal } from '../../composables/useChangeJournal';
import { useUrlSyncedState } from '../../composables/useUrlSyncedState';
import ChangeJournalFilters from '../../components/change-journal/ChangeJournalFilters.vue';
import ChangeJournalList from '../../components/change-journal/ChangeJournalList.vue';
import { CHANGE_JOURNAL_LABELS as L } from '../../components/change-journal/changeJournalLabels';
import { journalPageColumns } from '../../components/change-journal/journalPageColumns';
import { legacyEntityTypeCondition, toChangeJournalFilter } from '../../utils/changeJournalFilter';

const URL_DEFAULTS = { conditions: '' };

const route = useRoute();
const router = useRouter();
const conditions = ref<FilterCondition[]>([]);
const managers = ref<ManagerOption[]>([]);

const journal = useChangeJournal(request =>
    fetchChangeJournal(toChangeJournalFilter(conditions.value), request),
);
const { entries, totalItems, page, pageSize, loading, error, load } = journal;
const { fromQuery, pushQuery } = useUrlSyncedState(URL_DEFAULTS);

const columns = (): ReturnType<typeof journalPageColumns> => journalPageColumns();

function readUrl(): void {
    const parsed = { ...URL_DEFAULTS };
    page.value = 1;
    fromQuery(parsed, page);
    const legacy = legacyEntityTypeCondition(route.query.entityType);
    if (legacy.length && !parsed.conditions) {
        // Old `?entityType=` links become a condition; the foreign key is dropped from the URL.
        const rest = Object.entries(route.query).filter(([key]) => key !== 'entityType');
        void router.replace({
            query: { ...Object.fromEntries(rest), conditions: conditionsToQuery(legacy) },
        });
        parsed.conditions = conditionsToQuery(legacy);
    }
    conditions.value = conditionsFromQuery(parsed.conditions, columns());
}

function onConditions(next: FilterCondition[]): void {
    conditions.value = next;
    page.value = 1;
    pushQuery({ conditions: conditionsToQuery(next) }, page);
    void load(1);
}

function onPage(target: number): void {
    page.value = target;
    pushQuery({ conditions: conditionsToQuery(conditions.value) }, page);
    void load(target);
}

watch(
    () => route.query,
    () => {
        const before = JSON.stringify([conditions.value, page.value]);
        readUrl();
        if (JSON.stringify([conditions.value, page.value]) !== before) void load();
    },
);

onMounted(async () => {
    readUrl();
    void load();
    // Names are a convenience: without them the list falls back to administrator ids.
    managers.value = await fetchManagerOptions().catch(() => []);
});
</script>

<template>
    <div class="change-journal-page">
        <div class="change-journal-page__breadcrumb">{{ L.breadcrumb }}</div>
        <h1 class="change-journal-page__title">
            {{ L.pageTitle }}
            <GlossaryHint term="changeJournal" />
        </h1>
        <p class="change-journal-page__subtitle">{{ L.pageSubtitle }}</p>

        <MvPanel>
            <ChangeJournalFilters :model-value="conditions" @update:model-value="onConditions" />
        </MvPanel>

        <ChangeJournalList
            :entries="entries"
            :total-items="totalItems"
            :page="page"
            :page-size="pageSize"
            :loading="loading"
            :error="error"
            :managers="managers"
            show-entity
            @update:page="onPage"
            @retry="load()"
        />
    </div>
</template>

<style scoped>
.change-journal-page {
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-width: 0;
}

.change-journal-page__breadcrumb,
.change-journal-page__subtitle {
    margin: 0;
    color: var(--app-nav-label);
    font-size: 13px;
}

.change-journal-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}
</style>
