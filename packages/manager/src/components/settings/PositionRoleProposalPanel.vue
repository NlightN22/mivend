<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel } from '@mivend/ui-kit';
import { fetchPositionRoleProposal, type PositionRoleProposal } from '../../api/positionRoleRules';
import type { PositionRoleRuleInput } from '../../api/generated/graphql';
import { useRoleLabels } from '../../composables/useRoleLabels';

// Nothing is applied here: each row is added only by pressing its button, then the proposal is rebuilt.
defineProps<{ saving: boolean }>();
const emit = defineEmits<{ apply: [inputs: PositionRoleRuleInput[]] }>();
const { t } = useI18n();
const { roleName } = useRoleLabels();
const proposal = ref<PositionRoleProposal | null>(null);
const error = ref('');
const loading = ref(false);

async function run(): Promise<void> {
    error.value = '';
    loading.value = true;
    try {
        proposal.value = await fetchPositionRoleProposal();
    } catch (e) {
        error.value = e instanceof Error ? e.message : t('positionRoles.loadFailed');
    } finally {
        loading.value = false;
    }
}
defineExpose({ run, proposal });

const exactInput = (p: PositionRoleProposal['positions'][number]): PositionRoleRuleInput => ({
    kind: 'position',
    positionErpId: p.positionErpId,
    roleCode: p.roleCode,
});
const keywordInput = (k: PositionRoleProposal['keywords'][number]): PositionRoleRuleInput => ({
    kind: 'keyword',
    keyword: k.keyword,
    roleCode: k.roleCode,
    priority: k.priority,
});
const isEmpty = (p: PositionRoleProposal): boolean =>
    !p.positions.length && !p.keywords.length && !p.conflicts.length;
</script>

<template>
    <MvPanel :title="t('positionRoles.proposal.title')">
        <p class="proposal__lead">{{ t('positionRoles.proposal.lead') }}</p>
        <MvButton :loading="loading" @click="run">{{ t('positionRoles.proposal.run') }}</MvButton>
        <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>
        <template v-if="proposal">
            <p v-if="isEmpty(proposal)" class="proposal__lead">
                {{ t('positionRoles.proposal.nothing') }}
            </p>
            <section v-if="proposal.positions.length" class="proposal__section">
                <header class="proposal__head">
                    <h3>{{ t('positionRoles.proposal.positions') }}</h3>
                    <MvButton
                        size="sm"
                        variant="secondary"
                        :disabled="saving"
                        @click="emit('apply', proposal.positions.map(exactInput))"
                        >{{ t('positionRoles.proposal.addAll') }}</MvButton
                    >
                </header>
                <ul class="proposal__list">
                    <li
                        v-for="p in proposal.positions"
                        :key="p.positionErpId"
                        class="proposal__item"
                    >
                        <span class="proposal__text">
                            <strong>{{ p.name }}</strong> → {{ roleName(p.roleCode) }}
                            <span class="proposal__meta">
                                {{
                                    t('positionRoles.proposal.agree', {
                                        agree: p.agreeCount,
                                        holders: p.holderCount,
                                    })
                                }}<template v-if="p.currentRoleCode">
                                    ,
                                    {{
                                        t('positionRoles.proposal.current', {
                                            role: roleName(p.currentRoleCode),
                                        })
                                    }}</template
                                >
                            </span>
                        </span>
                        <MvButton
                            size="sm"
                            :disabled="saving"
                            @click="emit('apply', [exactInput(p)])"
                            >{{ t('positionRoles.proposal.add') }}</MvButton
                        >
                    </li>
                </ul>
            </section>
            <section v-if="proposal.keywords.length" class="proposal__section">
                <header class="proposal__head">
                    <h3>{{ t('positionRoles.proposal.keywords') }}</h3>
                    <MvButton
                        size="sm"
                        variant="secondary"
                        :disabled="saving"
                        @click="emit('apply', proposal.keywords.map(keywordInput))"
                        >{{ t('positionRoles.proposal.addAll') }}</MvButton
                    >
                </header>
                <ul class="proposal__list">
                    <li v-for="k in proposal.keywords" :key="k.keyword" class="proposal__item">
                        <span class="proposal__text">
                            <strong>«{{ k.keyword }}»</strong> → {{ roleName(k.roleCode) }}
                            <span class="proposal__meta">
                                {{
                                    t('positionRoles.proposal.agree', {
                                        agree: k.agreeCount,
                                        holders: k.holderCount,
                                    })
                                }}.
                                {{
                                    t('positionRoles.proposal.coverage', {
                                        count: k.matchCount,
                                        ambiguous: k.ambiguousCount,
                                    })
                                }}
                            </span>
                        </span>
                        <MvButton
                            size="sm"
                            :disabled="saving"
                            @click="emit('apply', [keywordInput(k)])"
                            >{{ t('positionRoles.proposal.add') }}</MvButton
                        >
                    </li>
                </ul>
            </section>
            <section v-if="proposal.conflicts.length" class="proposal__section">
                <h3>{{ t('positionRoles.proposal.conflicts') }}</h3>
                <ul class="proposal__list">
                    <li
                        v-for="c in proposal.conflicts"
                        :key="c.positionErpId"
                        class="proposal__item"
                    >
                        <span class="proposal__text">
                            <strong>{{ c.name }}</strong>
                            <span class="proposal__meta">
                                {{
                                    c.votes
                                        .map(v =>
                                            t('positionRoles.proposal.votes', {
                                                role: roleName(v.roleCode),
                                                count: v.count,
                                            }),
                                        )
                                        .join(', ')
                                }}
                            </span>
                        </span>
                    </li>
                </ul>
            </section>
        </template>
    </MvPanel>
</template>

<style scoped>
.proposal__lead {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--app-text-body2);
}
.proposal__section {
    margin-top: 16px;
}
.proposal__head {
    display: flex;
    justify-content: space-between;
    align-items: center;
}
.proposal__head h3,
.proposal__section > h3 {
    margin: 0 0 8px;
    font-size: 15px;
}
.proposal__list {
    margin: 0;
    padding: 0;
    list-style: none;
}
.proposal__item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 8px 0;
    border-top: 1px solid var(--app-border, var(--el-border-color-lighter));
}
.proposal__meta {
    display: block;
    font-size: 12px;
    color: var(--app-text-body2);
}
</style>
