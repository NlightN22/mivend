<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { MvButton, MvInlineEditField, MvStatusBadge, MvEntityActionButton } from '@mivend/ui-kit';
import TerritoryLifecycleDialog from './TerritoryLifecycleDialog.vue';
import TerritoryHeadDialog from './TerritoryHeadDialog.vue';
import { renameTerritory } from '../../api/territories';
import {
    TERRITORY_STATUS_VARIANT,
    territoryStatusKey,
    type TerritoryCardData,
} from '../../api/territories';
import { useDepartmentFilterOptions } from '../../composables/useDepartmentFilterOptions';
import { useManagerFilterOptions } from '../../composables/useManagerFilterOptions';

const props = defineProps<{ territory: TerritoryCardData }>();
const emit = defineEmits<{ changed: [] }>();
const changing = ref(false);
const lifecycle = ref<'close' | 'delete' | null>(null);
const { t } = useI18n();
const router = useRouter();
const rename = async (name: string): Promise<void> => {
    await renameTerritory(props.territory.id, name);
    emit('changed');
};
const active = computed(() => territoryStatusKey(props.territory.status) === 'active');
const departments = useDepartmentFilterOptions();
const managers = useManagerFilterOptions();

const status = computed(() => territoryStatusKey(props.territory.status));
const department = computed(
    () =>
        departments.value.find(o => o.value === props.territory.departmentErpId)?.label ??
        props.territory.departmentErpId,
);
const head = computed(
    () =>
        managers.value.find(o => o.value === props.territory.headAdministratorId)?.label ??
        `#${props.territory.headAdministratorId}`,
);
const assignee = computed(() => {
    const id = props.territory.currentAssigneeId;
    return id ? (managers.value.find(o => o.value === id)?.label ?? `#${id}`) : '';
});
</script>

<template>
    <div class="territory-header">
        <div class="territory-header__breadcrumb">
            <RouterLink to="/territories">{{ t('territories.page.breadcrumb') }}</RouterLink> /
            {{ territory.name }}
        </div>
        <div class="territory-header__title-row">
            <MvInlineEditField
                :model-value="territory.name"
                :can-edit="territory.canEdit"
                :save="rename"
                :error-text="t('territories.rename.failed')"
            >
                <h1 class="territory-header__title">{{ territory.name }}</h1>
            </MvInlineEditField>
            <MvStatusBadge :variant="TERRITORY_STATUS_VARIANT[status]">{{
                t(`territories.status.${status}`)
            }}</MvStatusBadge>
            <MvStatusBadge variant="info">{{
                t(`territories.type.${territory.type === 'product' ? 'product' : 'primary'}`)
            }}</MvStatusBadge>
        </div>
        <dl class="territory-header__facts">
            <div>
                <dt>{{ t('territories.list.columns.department') }}</dt>
                <dd>{{ department }}</dd>
            </div>
            <div>
                <dt>{{ t('territories.list.columns.channel') }}</dt>
                <dd>{{ territory.channelName }}</dd>
            </div>
            <div>
                <dt>{{ t('territories.list.columns.head') }}</dt>
                <dd>
                    {{ head }}
                    <MvButton
                        v-if="territory.canEdit"
                        variant="secondary"
                        size="sm"
                        @click="changing = true"
                        >{{ t('territories.head.change') }}</MvButton
                    >
                </dd>
            </div>
            <div>
                <dt>{{ t('territories.list.columns.assignee') }}</dt>
                <dd>{{ assignee || t('territories.card.noAssignee') }}</dd>
            </div>
        </dl>
        <div v-if="territory.canEdit" class="territory-header__actions">
            <MvEntityActionButton
                v-if="active"
                size="sm"
                @click="lifecycle = 'close'"
                action="close"
                :label="t('territories.lifecycle.close.action')"
            />
            <MvEntityActionButton
                size="sm"
                @click="lifecycle = 'delete'"
                action="delete"
                :label="t('territories.lifecycle.delete.action')"
            />
        </div>
        <TerritoryLifecycleDialog
            v-if="lifecycle"
            :territory-id="territory.id"
            :mode="lifecycle"
            @cancel="lifecycle = null"
            @done="
                lifecycle === 'delete' ? router.push('/territories') : emit('changed');
                lifecycle = null;
            "
        />
        <TerritoryHeadDialog
            v-if="changing"
            :territory-id="territory.id"
            :current="territory.headAdministratorId"
            @close="changing = false"
            @changed="
                changing = false;
                emit('changed');
            "
        />
    </div>
</template>

<style scoped>
.territory-header {
    margin-bottom: 16px;
}

.territory-header__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.territory-header__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.territory-header__title-row {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
}

.territory-header__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.territory-header__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
}

.territory-header__facts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 32px;
    margin: 12px 0 0;
}

.territory-header__facts dt {
    color: var(--app-text-grey);
    font-size: 12px;
}

.territory-header__facts dd {
    margin: 2px 0 0;
}

@media (max-width: 800px) {
    .territory-header__title {
        font-size: 22px;
    }
}
</style>
