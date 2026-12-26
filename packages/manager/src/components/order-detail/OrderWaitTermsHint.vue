<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvHelpHint } from '@mivend/ui-kit';
import { formatDateTime } from '../../i18n/format';
import type { OrderDetail } from '../../api/orderDetail';

const props = defineProps<{ waitTerms: NonNullable<OrderDetail['waitTerms']> }>();
const { t, te } = useI18n();
const POINT_KINDS = new Set(['cancel-warning', 'end-reminder', 'prepaid-release']);

const rows = computed(() =>
    props.waitTerms.terms.map(term => ({
        key: `${term.kind}:${term.source}:${term.endsAt ?? ''}`,
        kind: t(`orderDetail.waitTerms.kind.${term.kind}`),
        until: term.endsAt ? formatDateTime(term.endsAt) : null,
        point: POINT_KINDS.has(term.kind),
        days: term.days,
        limitDays: term.limitDays,
        source: t(`orderDetail.waitTerms.source.${term.source}`),
        depends: term.dependsOn.map(code =>
            te(`orderDetail.waitTerms.depends.${code}`)
                ? t(`orderDetail.waitTerms.depends.${code}`)
                : code,
        ),
    })),
);
</script>

<template>
    <MvHelpHint
        :label="t('orderDetail.waitTerms.label')"
        :title="t('orderDetail.waitTerms.title')"
        :text="t('orderDetail.waitTerms.intro')"
    >
        <ul v-if="rows.length" class="wait-terms" data-testid="wait-terms">
            <li v-for="row in rows" :key="row.key" class="wait-terms__item">
                <strong>{{ row.kind }}</strong>
                <span v-if="row.until">
                    —
                    {{
                        t(row.point ? 'orderDetail.waitTerms.on' : 'orderDetail.waitTerms.until', {
                            date: row.until,
                        })
                    }}</span
                >
                <span v-if="row.days !== null">
                    ({{ t('orderDetail.waitTerms.days', { days: row.days }) }})</span
                >
                <div class="wait-terms__meta">
                    {{ t('orderDetail.waitTerms.sourceLabel') }}: {{ row.source }}
                    <template v-if="row.limitDays !== null">
                        · {{ t('orderDetail.waitTerms.limit', { days: row.limitDays }) }}
                    </template>
                </div>
                <div class="wait-terms__meta">
                    {{ t('orderDetail.waitTerms.dependsLabel') }}: {{ row.depends.join(', ') }}
                </div>
            </li>
        </ul>
        <p v-else class="wait-terms__meta" data-testid="wait-terms-none">
            {{ t('orderDetail.waitTerms.none') }}
        </p>
        <p class="wait-terms__cancel" data-testid="wait-terms-cancel">
            {{
                waitTerms.autoCancelAt
                    ? t('orderDetail.waitTerms.autoCancel', {
                          date: formatDateTime(waitTerms.autoCancelAt),
                      })
                    : t('orderDetail.waitTerms.neverCancelled')
            }}
        </p>
    </MvHelpHint>
</template>

<style scoped>
.wait-terms {
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
}

.wait-terms__item + .wait-terms__item {
    margin-top: 8px;
}

.wait-terms__meta {
    color: var(--app-text-grey);
    font-size: 0.85em;
}

.wait-terms__cancel {
    margin: 8px 0 0;
    font-weight: 600;
}
</style>
