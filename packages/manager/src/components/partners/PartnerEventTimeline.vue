<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvDateTimeCell } from '@mivend/ui-kit';
import { operationKey, type StructureLogEntry } from '../../api/partnerStructure';

defineProps<{
    entries: StructureLogEntry[];
    actors: Map<string, string>;
    detailed?: boolean;
}>();
const { t } = useI18n();
</script>

<template>
    <ol class="event-timeline">
        <li v-for="e in entries" :key="e.id" class="event-timeline__item">
            <strong class="event-timeline__title">{{ t(operationKey(e.operation)) }}</strong>
            <p v-if="e.reason" class="event-timeline__reason">{{ e.reason }}</p>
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
