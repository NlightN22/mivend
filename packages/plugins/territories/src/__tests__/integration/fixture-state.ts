import type { DataSource } from 'typeorm';

import type { Fixture } from './fixture-types';

export const initialState = (): Fixture['state'] => ({
    scope: { kind: 'all', administratorId: '1' },
    visible: null,
    departments: new Map(),
    teams: new Map(),
    teamErpIds: new Map(),
    realHierarchy: false,
    notAssignees: new Set(),
    erpIds: new Map([
        ['1', 'erp-1'],
        ['2', 'erp-2'],
    ]),
});

export async function resetFixture(
    dataSource: DataSource,
    state: Fixture['state'],
    sent: Fixture['sent'],
    port: Fixture['port'],
): Promise<void> {
    await dataSource.query(
        'TRUNCATE "administrator", "employee_manager", "territory_control", "counterparty_group_erp", "partner_territory_member", "partner_territory_backfill_log", "partner_primary_territory_resolution", "partner_owner_assignment", "staff_position", "partner", "partner_counterparty", "territory_product_rule", "territory_product_range", "territory_product_control_rule", "territory_product_control_range", "territory_counterparty_product", "territory_range_change", "territory_product_violation", "territory_range_gain_application", "territory_product_control_refresh", "territory_product_size", "product_translation", "product_variant", "product", "manufacturer", "collection_product_variants_product_variant", "product_facet_values_facet_value", "product_variant_facet_values_facet_value", "erp_property", "erp_property_typed_value", "sales_plan", "product_scope_version", "product_scope", "territory_assignee", "territory_transfer_request", "territory", "sales_channel", "counterparty", "department" RESTART IDENTITY CASCADE',
    );
    state.scope = { kind: 'all', administratorId: '1' };
    state.visible = null;
    state.departments = new Map();
    state.teams.clear();
    state.teamErpIds.clear();
    state.realHierarchy = false;
    state.notAssignees.clear();
    state.erpIds = initialState().erpIds;
    sent.length = 0;
    port.enqueued.length = 0;
    port.cancelled.length = 0;
}
