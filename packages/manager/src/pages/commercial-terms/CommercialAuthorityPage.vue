<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { COMMERCIAL_APPROVAL_KINDS, approvalKindKey } from '../../utils/commercialApprovalKinds';
import CommercialTermsTabs from '../../components/commercial-terms/CommercialTermsTabs.vue';

const { t } = useI18n();
</script>

<template>
    <div>
        <CommercialTermsTabs />
        <h1 class="authority__title">
            {{ t('commercialTerms.authority.title') }}
            <GlossaryHint term="commercialAuthority" />
        </h1>
        <MvNotice variant="info" class="authority__intro" data-testid="authority-intro">{{
            t('commercialTerms.authority.intro')
        }}</MvNotice>
        <h2 class="authority__subtitle">{{ t('commercialTerms.authority.kindsTitle') }}</h2>
        <p class="authority__hint">{{ t('commercialTerms.authority.kindsHint') }}</p>
        <ul class="authority__list" data-testid="authority-kinds">
            <li v-for="kind in COMMERCIAL_APPROVAL_KINDS" :key="kind" class="authority__row">
                <strong>{{ t(`commercialTerms.authority.kinds.${approvalKindKey(kind)}`) }}</strong>
                <span class="authority__facts">
                    {{ t('commercialTerms.authority.facts') }}:
                    {{ t(`commercialTerms.authority.factsByKind.${approvalKindKey(kind)}`) }}
                </span>
            </li>
        </ul>
    </div>
</template>

<style scoped>
.authority__title {
    margin: 0 0 12px;
    font-size: 24px;
    letter-spacing: -0.03em;
}
.authority__intro {
    max-width: 720px;
}
.authority__subtitle {
    margin: 20px 0 4px;
    font-size: 18px;
}
.authority__hint {
    margin: 0 0 12px;
    color: var(--app-text-body2);
    font-size: 14px;
}
.authority__list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    max-width: 720px;
    margin: 0;
    padding: 0;
    list-style: none;
}
.authority__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    padding: 12px 14px;
    background: var(--app-surface);
    border: 1px solid var(--app-nav-border);
    border-radius: 14px;
    overflow-wrap: anywhere;
}
.authority__facts {
    color: var(--app-text-body2);
    font-size: 13px;
}
</style>
