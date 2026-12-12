import { Contract } from '@mivend/plugin-counterparty';

import type { PartnerFixture } from './partner-fixture';

let contractSeq = 0;

export interface CreditKit {
    sql: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;
    managed: (name: string) => Promise<number>;
    contract: (counterpartyId: number, over?: Partial<Contract>, main?: boolean) => Promise<void>;
    figures: (
        partnerId: number,
    ) => Promise<{ creditLimitAmount: string | null; creditTermDays: number | null }>;
    initLogs: () => Promise<Array<{ partnerIds: number[] }>>;
    bare: (name: string) => Promise<{ counterpartyId: number; partnerId: number }>;
}

export function creditKit(fixture: () => PartnerFixture): CreditKit {
    const f = fixture;
    const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> =>
        f().dataSource.query(text, params);
    const managed = async (name: string): Promise<number> => {
        const id = await f().counterparty(name);
        await sql(`UPDATE counterparty SET "assignedManagerId" = '1' WHERE id = $1`, [id]);
        return id;
    };
    const contract = async (
        counterpartyId: number,
        over: Partial<Contract> = {},
        main = false,
    ): Promise<void> => {
        contractSeq += 1;
        const saved = await f()
            .dataSource.getRepository(Contract)
            .save(
                new Contract({
                    erpId: `contract-${contractSeq}`,
                    number: `N-${contractSeq}`,
                    counterpartyId: String(counterpartyId),
                    organizationId: 'org',
                    priceTypeId: 'price',
                    contractKind: 'main',
                    contractType: 'supply',
                    isActive: true,
                    controlledIndividually: false,
                    creditLimit: '100',
                    debtDaysLimit: null,
                    ...over,
                } as never),
            );
        if (main)
            await sql('UPDATE counterparty SET "mainContractId" = $2 WHERE id = $1', [
                counterpartyId,
                saved.erpId,
            ]);
    };
    const figures = async (
        partnerId: number,
    ): Promise<{ creditLimitAmount: string | null; creditTermDays: number | null }> =>
        (
            await sql<{ creditLimitAmount: string | null; creditTermDays: number | null }>(
                'SELECT "creditLimitAmount", "creditTermDays" FROM partner WHERE id = $1',
                [partnerId],
            )
        )[0];
    const initLogs = (): Promise<Array<{ partnerIds: number[] }>> =>
        sql(
            `SELECT "partnerIds" FROM partner_structure_log WHERE operation = 'credit-init' ORDER BY id`,
        );
    const bare = async (name: string): Promise<{ counterpartyId: number; partnerId: number }> => {
        const counterpartyId = await managed(name);
        const created = await f().write.createManual(f().ctx, {
            counterpartyId: String(counterpartyId),
            responsibleAdministratorId: '1',
        });
        return { counterpartyId, partnerId: Number(created.id) };
    };
    return { sql, managed, contract, figures, initLogs, bare };
}
