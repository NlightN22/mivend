<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvDateTimeCell, MvNotice, MvPagination } from '@mivend/ui-kit';
import { operationKey } from '../../api/partnerStructure';
import { usePartnerStructureLog } from '../../composables/usePartnerStructureLog';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const log = usePartnerStructureLog(toRef(props, 'partnerId'));
</script>

<template>
    <section>
        <h3 class="structure-log__title">{{ t('partners.structure.log.title') }}</h3>
        <MvNotice v-if="log.failed.value" variant="warning">{{
            t('partners.structure.log.loadFailed')
        }}</MvNotice>
        <p v-else-if="!log.loading.value && !log.items.value.length" class="structure-log__empty">
            {{ t('partners.structure.log.empty') }}
        </p>
        <ul class="structure-log__list">
            <li v-for="e in log.items.value" :key="e.id" class="structure-log__row">
                <div class="structure-log__head">
                    <strong>{{ t(operationKey(e.operation)) }}</strong>
                    <span class="structure-log__meta">
                        {{ t('partners.structure.log.from', { date: e.effectiveDate }) }} ·
                        {{
                            e.actorAdministratorId
                                ? (log.actors.value.get(e.actorAdministratorId) ??
                                  `#${e.actorAdministratorId}`)
                                : '—'
                        }}
                    </span>
                    <span class="structure-log__when"
                        ><MvDateTimeCell :value="e.createdAt as string"
                    /></span>
                </div>
                <p class="structure-log__reason">{{ e.reason }}</p>
                <p class="structure-log__meta">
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
            </li>
        </ul>
        <MvPagination
            v-if="log.totalItems.value > log.pageSize"
            v-model:page="log.page.value"
            :page-size="log.pageSize"
            :total="log.totalItems.value"
        />
    </section>
</template>

<style scoped>
.structure-log__title {
    margin: 0 0 8px;
    font-size: 15px;
}

.structure-log__list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.structure-log__row {
    padding: 10px 0;
    border-bottom: 1px solid var(--app-border);
}

.structure-log__head {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: baseline;
}

.structure-log__reason {
    margin: 4px 0;
    font-size: 14px;
}

.structure-log__when {
    margin-left: auto;
    font-size: 13px;
}

.structure-log__meta,
.structure-log__empty {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0;
}

.structure-log__meta a {
    color: inherit;
}
</style>
