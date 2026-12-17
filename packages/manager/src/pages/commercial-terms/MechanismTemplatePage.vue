<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import CommercialTermsTabs from '../../components/commercial-terms/CommercialTermsTabs.vue';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { MvButton, MvErrorState, MvModal, MvNotice, MvSkeleton } from '@mivend/ui-kit';
import TemplateForm from '../../components/mechanism-templates/TemplateForm.vue';
import TemplateSummary from '../../components/mechanism-templates/TemplateSummary.vue';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import { NEW_TEMPLATE, useMechanismTemplatePage } from '../../composables/useMechanismTemplatePage';
import { formatDate } from '../../i18n/format';
import { useAuthStore } from '../../stores/auth';
import { fieldsFor } from '../../utils/mechanismTemplate';

const { t } = useI18n();
const route = useRoute();
const auth = useAuthStore();
const uuid = computed(() => String(route.params.uuid));
const page = useMechanismTemplatePage(uuid);
const { template, options, form, loading, failed, busy, errors, saved, editable } = page;
const { code, templateName, templatePurpose } = useMechanismTemplateLabels();

const canManage = computed(() => auth.hasPermission('ManageCommercialSettings'));
const title = computed(() =>
    template.value ? templateName(template.value) : t('mechanismTemplate.page.newTitle'),
);
const builtInName = computed(() =>
    template.value?.nameKey ? templateName({ key: template.value.key }) : '',
);
const purpose = computed(() => (template.value ? templatePurpose(template.value) : ''));
const fields = computed(() => fieldsFor(options.value?.fields ?? [], form.value.documentKinds));
const hasDraft = computed(() => template.value?.versions?.some(v => v.status === 'draft'));
const isRetired = computed(() => template.value?.versions?.every(v => v.status === 'retired'));
const confirmRetire = ref(false);
const retire = async (): Promise<void> => {
    confirmRetire.value = false;
    await page.retire();
};
</script>

<template>
    <div class="template-page">
        <CommercialTermsTabs />
        <div>
            <RouterLink to="/commercial-terms/templates">{{
                t('mechanismTemplate.page.back')
            }}</RouterLink>
        </div>
        <MvErrorState
            v-if="failed"
            :title="t('settingsCommercial.loadFailedTitle')"
            :message="t('settingsCommercial.loadFailedMessage')"
            :retry-label="t('common.retry')"
            @retry="page.reload"
        />
        <MvSkeleton v-else-if="loading || !options || (!template && uuid !== NEW_TEMPLATE)" />
        <template v-else>
            <header>
                <h1 class="template-page__title">
                    {{ title }}
                    <GlossaryHint term="mechanismTemplate" />
                </h1>
                <p v-if="template" class="template-page__meta" data-testid="template-meta">
                    {{ t('mechanismTemplate.page.number', { number: template.number ?? '—' }) }} ·
                    {{ t('mechanismTemplate.page.version', { version: template.version }) }} ·
                    {{ code('status', template.status) }}
                </p>
                <p v-if="purpose" class="template-page__meta">{{ purpose }}</p>
            </header>
            <MvNotice v-if="template && !editable" variant="info">{{
                t('mechanismTemplate.page.immutable')
            }}</MvNotice>
            <MvNotice v-if="errors.length" variant="error">
                <ul class="template-page__errors">
                    <li v-for="message in errors" :key="message">{{ message }}</li>
                </ul>
            </MvNotice>
            <MvNotice v-if="saved" variant="success">{{
                t(`mechanismTemplate.done.${saved}`)
            }}</MvNotice>
            <TemplateSummary :form="form" :fields="fields" />
            <TemplateForm
                v-model:form="form"
                :options="options"
                :name-placeholder="builtInName"
                :disabled="!editable || !canManage || !!busy"
            />
            <div v-if="canManage" class="template-page__actions">
                <template v-if="editable">
                    <MvButton
                        variant="secondary"
                        :loading="busy === 'saved'"
                        :disabled="!!busy"
                        @click="page.save"
                        >{{ t('mechanismTemplate.actions.saveDraft') }}</MvButton
                    >
                    <MvButton
                        :loading="busy === 'published'"
                        :disabled="!!busy"
                        @click="page.publish"
                        >{{ t('mechanismTemplate.actions.publish') }}</MvButton
                    >
                </template>
                <MvButton
                    v-else-if="!hasDraft"
                    :loading="busy === 'versionCreated'"
                    :disabled="!!busy"
                    @click="page.newVersion"
                    >{{ t('mechanismTemplate.actions.newVersion') }}</MvButton
                >
                <MvButton
                    v-if="template && !isRetired"
                    variant="secondary"
                    :disabled="!!busy"
                    @click="confirmRetire = true"
                    >{{ t('mechanismTemplate.actions.retire') }}</MvButton
                >
            </div>
            <section v-if="template?.versions?.length">
                <h2 class="template-page__subtitle">{{ t('mechanismTemplate.page.versions') }}</h2>
                <ul class="template-page__versions">
                    <li v-for="item in template.versions" :key="item.uuid">
                        <RouterLink :to="`/commercial-terms/templates/${item.uuid}`">{{
                            t('mechanismTemplate.page.version', { version: item.version })
                        }}</RouterLink>
                        · {{ code('status', item.status) }}
                        <template v-if="item.publishedAt">
                            · {{ formatDate(item.publishedAt) }}</template
                        >
                    </li>
                </ul>
            </section>
        </template>
        <MvModal
            v-if="confirmRetire"
            :title="t('mechanismTemplate.actions.retire')"
            @close="confirmRetire = false"
        >
            <p>{{ t('mechanismTemplate.page.retireConfirm') }}</p>
            <div class="template-page__actions">
                <MvButton @click="retire">{{ t('mechanismTemplate.actions.retire') }}</MvButton>
                <MvButton variant="secondary" @click="confirmRetire = false">{{
                    t('common.cancel')
                }}</MvButton>
            </div>
        </MvModal>
    </div>
</template>

<style scoped>
.template-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 860px;
}
.template-page__title {
    margin: 0 0 6px;
    font-size: 24px;
    letter-spacing: -0.03em;
}
.template-page__subtitle {
    margin: 0 0 8px;
    font-size: 16px;
}
.template-page__meta {
    margin: 0 0 4px;
    color: var(--app-text-body2);
    font-size: 14px;
}
.template-page__errors,
.template-page__versions {
    margin: 0;
    padding-left: 18px;
}
.template-page__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
}
</style>
