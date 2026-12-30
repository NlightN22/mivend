<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateTimeCell, MvNotice, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import type { PrintTemplate } from '../../api/printTemplates';
import { usePrintTemplateCard } from '../../composables/usePrintTemplateCard';
import PrintTemplatePlaceholders from './PrintTemplatePlaceholders.vue';
import PrintTemplatePreview from './PrintTemplatePreview.vue';

const props = defineProps<{
    template: PrintTemplate;
    canUpload: boolean;
    canApprove: boolean;
}>();
const emit = defineEmits<{ changed: [] }>();
const { t, te } = useI18n();
const card = usePrintTemplateCard(props.template.kind, props.template.language, () =>
    emit('changed'),
);
const fileInput = ref<HTMLInputElement | null>(null);

const title = computed(() => {
    const kind = te(`printTemplates.kinds.${props.template.kind}`)
        ? t(`printTemplates.kinds.${props.template.kind}`)
        : props.template.label;
    return `${kind} · ${t(`printTemplates.languages.${props.template.language}`)}`;
});
const state = computed(() => {
    if (!props.template.uploaded) return { key: 'notUploaded', variant: 'neutral' } as const;
    return props.template.approved
        ? ({ key: 'approved', variant: 'success' } as const)
        : ({ key: 'pending', variant: 'warning' } as const);
});

function pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void card.upload(file);
}
</script>

<template>
    <MvPanel :title="title">
        <div class="print-card">
            <div class="print-card__state">
                <MvStatusBadge :variant="state.variant">{{
                    t(`printTemplates.state.${state.key}`)
                }}</MvStatusBadge>
                <span v-if="template.fileName" class="print-card__meta">{{
                    t('printTemplates.file', { name: template.fileName })
                }}</span>
            </div>
            <p v-if="template.uploaded && template.uploadedByName" class="print-card__meta">
                {{ t('printTemplates.uploadedBy', { name: template.uploadedByName, at: '' }) }}
                <MvDateTimeCell :value="template.uploadedAt as string" />
            </p>
            <p v-if="template.approved && template.approvedByName" class="print-card__meta">
                {{ t('printTemplates.approvedBy', { name: template.approvedByName, at: '' }) }}
                <MvDateTimeCell :value="template.approvedAt as string" />
            </p>
            <p v-if="template.bodySha256" class="print-card__meta print-card__hash">
                {{ t('printTemplates.fingerprint', { hash: template.bodySha256.slice(0, 16) }) }}
            </p>

            <div class="print-card__actions">
                <template v-if="canUpload">
                    <input
                        ref="fileInput"
                        type="file"
                        accept=".html,.htm,text/html"
                        class="print-card__file"
                        :disabled="card.busy.value"
                        :aria-label="t('printTemplates.chooseFile')"
                        @change="pick"
                    />
                    <MvButton
                        variant="secondary"
                        :disabled="card.busy.value"
                        @click="fileInput?.click()"
                        >{{
                            template.uploaded
                                ? t('printTemplates.replace')
                                : t('printTemplates.upload')
                        }}</MvButton
                    >
                </template>
                <MvButton
                    v-if="template.uploaded && !card.body.value"
                    variant="secondary"
                    :disabled="card.busy.value"
                    @click="card.read"
                    >{{ t('printTemplates.read') }}</MvButton
                >
                <MvButton
                    v-if="card.body.value"
                    variant="secondary"
                    :disabled="card.busy.value"
                    @click="card.hide"
                    >{{ t('printTemplates.hideBody') }}</MvButton
                >
            </div>
            <p v-if="canUpload" class="print-card__meta">
                {{ t('printTemplates.limit', { limitKb: Math.round(template.maxBytes / 1024) }) }}
            </p>

            <MvNotice v-if="card.error.value" variant="error">{{ card.error.value }}</MvNotice>
            <MvNotice v-else-if="card.done.value" variant="success">{{ card.done.value }}</MvNotice>

            <div v-if="card.body.value" class="print-card__body">
                <h3 class="print-card__body-title">{{ t('printTemplates.bodyTitle') }}</h3>
                <PrintTemplatePreview :html="card.body.value.html" />
                <div v-if="canApprove && !template.approved" class="print-card__approve">
                    <p class="print-card__meta">{{ t('printTemplates.approveHint') }}</p>
                    <MvButton :disabled="card.busy.value" @click="card.approve">{{
                        t('printTemplates.approve')
                    }}</MvButton>
                </div>
            </div>

            <PrintTemplatePlaceholders :placeholders="template.placeholders" />
        </div>
    </MvPanel>
</template>

<style scoped>
.print-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
}

.print-card__state,
.print-card__actions,
.print-card__approve {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
}

.print-card__approve {
    margin-top: 4px;
}

.print-card__meta {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
    overflow-wrap: anywhere;
}

.print-card__hash {
    font-family: monospace;
}

.print-card__file {
    display: none;
}

.print-card__body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.print-card__body-title {
    margin: 0;
    font-size: 15px;
}
</style>
