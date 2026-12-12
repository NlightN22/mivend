import type { DataSource } from 'typeorm';

import { PortalPartnerGate } from '../../portal-partner.gate';

const noRows = async (): Promise<boolean> => false;

// Counterparty cannot import the partners plugin: tests stand in a source over a hand-rolled link table.
export function registerPartnerSource(predicate: (alias: string) => string): void {
    new PortalPartnerGate().register({
        hasCurrentPartner: noRows,
        currentPartnerSql: predicate,
        currentPartners: async () => new Map(),
    });
}

export const allowAllPartners = (): void => registerPartnerSource(() => 'true');

export async function createPartnerLinkTable(dataSource: DataSource): Promise<void> {
    await dataSource.query('CREATE TABLE test_partner_link ("counterpartyId" int NOT NULL)');
    registerPartnerSource(
        alias =>
            `EXISTS (SELECT 1 FROM test_partner_link pl WHERE pl."counterpartyId" = ${alias}.id)`,
    );
}
