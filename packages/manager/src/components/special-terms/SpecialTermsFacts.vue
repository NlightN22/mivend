<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge, formatDocumentNumber } from '@mivend/ui-kit';
import type { SpecialTermsDetail } from '../../api/specialTerms';
import { useCounterpartyPartners } from '../../composables/useCounterpartyPartners';
import { toDiscountRows } from '../discounts/discountsRows';
import PartnerNameLinks from '../partners/PartnerNameLinks.vue';
import { formatDate } from '../../i18n/format';
import { productsByIds } from '../../api/territoryProduct';
import { benefitText, benefitTypeLabel } from './benefit';
import { useLadderText } from '../../composables/useLadderText';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';

const props = defineProps<{ detail: SpecialTermsDetail }>();
const { t } = useI18n();
const labels = useMechanismTemplateLabels();
const ladderText = useLadderText();

const nameOf = (code: string | null | undefined): string | null =>
    code ? (props.detail.codeNames.get(code) ?? code) : null;

const partners = useCounterpartyPartners(() => props.detail.customers.map(c => c.id));

const row = computed(
    () =>
        toDiscountRows(
            [props.detail.entry],
            new Map([
                ...props.detail.codeNames,
                ...props.detail.customers.map(c => [c.id, c.name] as const),
            ]),
        )[0],
);
const approvalKey = computed(() => {
    const { status, stoppedAt } = props.detail.entry;
    if (stoppedAt) return 'approvalStopped';
    return status === 'materialized'
        ? 'approvalApproved'
        : `approval${status[0].toUpperCase()}${status.slice(1)}`;
});

const products = ref('');
onMounted(async () => {
    const ids = props.detail.entry.productIds ?? [];
    if (!ids.length) return;
    try {
        products.value = (await productsByIds(ids)).map(p => p.label).join(', ');
    } catch (e) {
        console.warn('[special-terms] could not name the products:', e);
    }
});

const dateOrDash = (value: string | null): string => (value ? formatDate(value) : '—');
</script>

<template>
    <dl class="special-terms-detail__facts">
        <div>
            <dt>{{ t('specialTerms.detail.number') }}</dt>
            <dd>{{ formatDocumentNumber(detail.entry.number) }}</dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.detail.status') }}</dt>
            <dd>
                <MvStatusBadge :variant="row.statusVariant">{{ row.statusLabel }}</MvStatusBadge>
                <p v-if="detail.entry.frozenAt" data-testid="special-terms-frozen">
                    {{
                        t('specialTerms.detail.frozenSince', {
                            date: formatDate(detail.entry.frozenAt),
                        })
                    }}
                </p>
            </dd>
        </div>
        <div v-if="detail.entry.template">
            <dt>{{ t('documentTemplates.label') }}</dt>
            <dd data-testid="document-template-ref">
                {{ labels.templateName(detail.entry.template) }} (v{{
                    detail.entry.template.version
                }})
            </dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.detail.benefitType') }}</dt>
            <dd data-testid="special-terms-benefit">
                {{ benefitTypeLabel(detail.entry.benefitType) }}
            </dd>
        </div>
        <div>
            <dt>
                {{
                    detail.entry.benefitType === 'fixed-price'
                        ? t('specialTerms.detail.fixedPrice')
                        : detail.entry.ladder
                          ? t('specialTerms.detail.topStep')
                          : t('specialTerms.detail.discount')
                }}
            </dt>
            <dd>{{ benefitText(detail.entry) }}</dd>
        </div>
        <div v-if="detail.entry.ladder" class="special-terms-detail__wide">
            <dt>{{ t('marketing.ladder.scale') }}</dt>
            <dd data-testid="special-terms-ladder">{{ ladderText(detail.entry.ladder) }}</dd>
        </div>
        <div v-if="detail.entry.productIds?.length" class="special-terms-detail__wide">
            <dt>{{ t('specialTerms.detail.products') }}</dt>
            <dd data-testid="special-terms-products">{{ products || '…' }}</dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.detail.priceType') }}</dt>
            <dd>{{ nameOf(detail.entry.priceTypeCode) ?? '—' }}</dd>
        </div>
        <div v-if="!detail.entry.productIds?.length">
            <dt>{{ t('specialTerms.detail.productGroup') }}</dt>
            <dd>
                {{ nameOf(detail.entry.facetValueCode) ?? t('specialTerms.detail.allProducts') }}
            </dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.detail.period') }}</dt>
            <dd>
                {{ dateOrDash(detail.entry.validFrom) }} –
                {{ dateOrDash(detail.entry.validTo) }}
            </dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.detail.customers') }}</dt>
            <dd data-testid="special-terms-customers">
                <PartnerNameLinks
                    v-if="detail.customers.length"
                    :items="
                        detail.customers.map(c => ({
                            key: c.id,
                            name: c.name,
                            partner: partners.get(c.id),
                        }))
                    "
                />
                <template v-else>{{ t('specialTerms.detail.allCustomers') }}</template>
            </dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.detail.contract') }}</dt>
            <dd>{{ detail.entry.contractNumber ?? '—' }}</dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.detail.commitment') }}</dt>
            <dd data-testid="special-terms-commitment">
                {{
                    detail.entry.commitmentNumber
                        ? formatDocumentNumber(detail.entry.commitmentNumber)
                        : t('specialTerms.detail.noCommitment')
                }}
            </dd>
        </div>
        <div v-if="detail.entry.commitmentExceptionReason">
            <dt>{{ t('specialTerms.detail.exceptionReason') }}</dt>
            <dd>{{ detail.entry.commitmentExceptionReason }}</dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.form.fields.commitmentMissAction') }}</dt>
            <dd data-testid="special-terms-miss-action">
                {{ t(`specialTerms.missAction.${detail.entry.commitmentMissAction ?? 'unset'}`) }}
            </dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.detail.belowFloor') }}</dt>
            <dd>
                {{
                    detail.entry.allowsBelowFloor
                        ? t('specialTerms.detail.belowFloorAsked')
                        : t('specialTerms.detail.belowFloorNo')
                }}
            </dd>
        </div>
        <div v-if="detail.entry.fundingOwnPercent !== null">
            <dt>{{ t('rebatePages.funding.own') }}</dt>
            <dd data-testid="special-terms-funding-own">{{ detail.entry.fundingOwnPercent }}</dd>
        </div>
        <div v-if="detail.entry.fundingSupplierPercent !== null">
            <dt>{{ t('rebatePages.funding.supplier') }}</dt>
            <dd data-testid="special-terms-funding-supplier">
                {{ detail.entry.fundingSupplierPercent }}
            </dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.detail.approval') }}</dt>
            <dd data-testid="special-terms-approval">
                {{ t(`specialTerms.detail.${approvalKey}`) }}
            </dd>
        </div>
        <div>
            <dt>{{ t('specialTerms.detail.shownToCustomer') }}</dt>
            <dd data-testid="special-terms-published">
                {{
                    detail.entry.publishedToClient
                        ? t('specialTerms.detail.shown')
                        : t('specialTerms.detail.notShown')
                }}
            </dd>
        </div>
        <div v-if="detail.entry.justification" class="special-terms-detail__wide">
            <dt>{{ t('specialTerms.detail.justification') }}</dt>
            <dd>{{ detail.entry.justification }}</dd>
        </div>
    </dl>
</template>

<style scoped>
.special-terms-detail__facts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
    gap: 14px 24px;
    margin: 0;
}

.special-terms-detail__facts dt {
    margin: 0 0 2px;
    font-size: 12px;
    color: var(--app-text-grey);
}

.special-terms-detail__facts dd {
    margin: 0;
    overflow-wrap: anywhere;
}

.special-terms-detail__wide {
    grid-column: 1 / -1;
}
</style>
