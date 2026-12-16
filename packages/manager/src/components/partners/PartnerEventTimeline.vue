<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvDateTimeCell } from '@mivend/ui-kit';
import { logDetailLines, operationKey, type StructureLogEntry } from '../../api/partnerStructure';
import { useCurrency } from '../../composables/useCurrency';
import { formatDecimal } from '../contracts/contractFormat';

defineProps<{
    entries: StructureLogEntry[];
    actors: Map<string, string>;
    detailed?: boolean;
}>();
const { t } = useI18n();
const { currencyCode } = useCurrency();
const dash = '—';
const amount = (v: string | null): string =>
    v === null ? dash : formatDecimal(v, currencyCode.value);
const days = (v: number | null): string => (v === null ? dash : String(v));
</script>

<template>
    <ol class="event-timeline">
        <li v-for="e in entries" :key="e.id" class="event-timeline__item">
            <strong class="event-timeline__title">{{ t(operationKey(e.operation)) }}</strong>
            <p v-if="e.reason" class="event-timeline__reason">{{ e.reason }}</p>
            <p
                v-for="line in logDetailLines(e)"
                :key="line.key"
                class="event-timeline__change"
                data-testid="timeline-change"
            >
                <template v-if="line.limit">{{
                    t('partners.structure.log.limitChange', {
                        from: amount(line.limit[0]),
                        to: amount(line.limit[1]),
                    })
                }}</template>
                <template v-else-if="line.term">{{
                    t('partners.structure.log.termChange', {
                        from: days(line.term[0]),
                        to: days(line.term[1]),
                    })
                }}</template>
                <template v-else-if="line.owner">{{
                    t('partners.structure.log.ownerChange', {
                        from: line.owner[0]
                            ? (actors.get(line.owner[0]) ?? `#${line.owner[0]}`)
                            : t('partners.structure.log.territoryOwner'),
                        to: line.owner[1]
                            ? (actors.get(line.owner[1]) ?? `#${line.owner[1]}`)
                            : t('partners.structure.log.territoryOwner'),
                    })
                }}</template>
            </p>
            <p v-if="detailed" class="event-timeline__meta" data-testid="timeline-detail">
                {{ t('partners.structure.log.from', { date: e.effectiveDate }) }} ·
                {{
                    t(
                        'partners.structure.log.counterparties',
                        { n: e.counterpartyIds.length },
                        e.counterpartyIds.length,
                    )
                }}
                <template v-for="p in e.partners" :key="p.id">
                    ·
                    <RouterLink :to="`/partners/${p.id}`">{{
                        p.name
                            ? t('partners.structure.log.partnerNamed', {
                                  number: p.number,
                                  name: p.name,
                              })
                            : t('partners.structure.log.partner', { id: p.id })
                    }}</RouterLink>
                </template>
            </p>
            <p class="event-timeline__meta">
                <MvDateTimeCell :value="e.createdAt as string" />
                <template v-if="e.actorAdministratorId">
                    ·
                    {{ actors.get(e.actorAdministratorId) ?? `#${e.actorAdministratorId}` }}
                </template>
            </p>
        </li>
    </ol>
</template>

<style scoped>
.event-timeline {
    list-style: none;
    margin: 0;
    padding: 0 0 0 16px;
    border-left: 2px solid var(--app-border);
}

.event-timeline__item {
    position: relative;
    padding: 0 0 14px 12px;
}

.event-timeline__item::before {
    content: '';
    position: absolute;
    left: -23px;
    top: 5px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--el-color-primary);
}

.event-timeline__reason,
.event-timeline__change,
.event-timeline__meta {
    margin: 2px 0 0;
    font-size: 13px;
}

.event-timeline__meta {
    color: var(--app-text-grey);
}

.event-timeline__meta a {
    color: inherit;
}
</style>
