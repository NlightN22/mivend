<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvPanel } from '@mivend/ui-kit';
import { useAddSliceMembers } from '../../composables/useAddSliceMembers';
import type { SalesSliceDimension } from '../../api/salesSlices';

const props = defineProps<{ setId: string; dimension: SalesSliceDimension }>();
const emit = defineEmits<{ added: [] }>();

const { t } = useI18n();
const form = useAddSliceMembers(
    () => props.setId,
    () => props.dimension,
);

async function submit(): Promise<void> {
    if (await form.submit()) emit('added');
}
</script>

<template>
    <MvPanel :title="t('salesKpis.members.add.title')">
        <form class="member-add" novalidate @submit.prevent="submit">
            <MvFormField
                :label="t('salesKpis.members.add.search')"
                :error="
                    form.pickedError.value
                        ? t(`salesKpis.members.add.errors.${form.pickedError.value}`)
                        : undefined
                "
            >
                <MvInput
                    v-model="form.term.value"
                    :error="!!form.pickedError.value"
                    :placeholder="t(`salesKpis.members.add.searchPlaceholder.${dimension}`)"
                />
            </MvFormField>
            <MvNotice
                v-if="form.term.value.trim() && !form.searching.value && !form.matches.value.length"
                variant="info"
                >{{ t('salesKpis.members.add.noMatches') }}</MvNotice
            >
            <ul v-if="form.matches.value.length" class="member-add__list">
                <li v-for="option in form.matches.value" :key="option.subjectId">
                    <button type="button" @click="form.pick(option)">{{ option.name }}</button>
                </li>
            </ul>
            <div v-if="form.picked.value.length" class="member-add__picked">
                <span class="member-add__picked-title">{{
                    t('salesKpis.members.add.picked', { count: form.picked.value.length })
                }}</span>
                <ul>
                    <li v-for="option in form.picked.value" :key="option.subjectId">
                        <span>{{ option.name }}</span>
                        <MvButton
                            variant="ghost"
                            size="sm"
                            native-type="button"
                            @click="form.unpick(option.subjectId)"
                            >{{ t('salesKpis.members.add.unpick') }}</MvButton
                        >
                    </li>
                </ul>
            </div>
            <div class="member-add__months">
                <MvFormField
                    :label="t('salesKpis.members.add.from')"
                    required
                    :error="
                        form.rangeError.value
                            ? t(`salesKpis.members.errors.${form.rangeError.value}`)
                            : undefined
                    "
                >
                    <MvInput
                        v-model="form.fromMonth.value"
                        type="month"
                        :error="!!form.rangeError.value"
                    />
                </MvFormField>
                <MvFormField :label="t('salesKpis.members.add.to')">
                    <MvInput v-model="form.toMonth.value" type="month" />
                </MvFormField>
            </div>
            <p class="member-add__hint">{{ t('salesKpis.members.add.hint') }}</p>
            <MvNotice v-if="form.failed.value" variant="warning">{{
                t('salesKpis.members.add.failed')
            }}</MvNotice>
            <div class="member-add__actions">
                <MvButton native-type="submit" :loading="form.submitting.value">{{
                    t('salesKpis.members.add.submit')
                }}</MvButton>
            </div>
        </form>
    </MvPanel>
</template>

<style scoped>
.member-add {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 640px;
}
.member-add__list,
.member-add__picked ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 240px;
    overflow-y: auto;
}
.member-add__list button {
    width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--app-nav-border);
    border-radius: 8px;
    background: var(--app-surface);
    color: var(--app-text-body2);
    text-align: left;
    cursor: pointer;
}
.member-add__picked-title {
    color: var(--app-text-grey);
    font-size: 13px;
}
.member-add__picked li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}
.member-add__months {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 12px;
}
.member-add__hint {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
.member-add__actions {
    display: flex;
    justify-content: flex-end;
}
</style>
