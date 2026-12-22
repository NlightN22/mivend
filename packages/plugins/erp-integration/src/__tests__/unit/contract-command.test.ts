import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fromBinary } from '@bufbuild/protobuf';
import { ContractCommandSchema } from '@nlightn22/event-contracts';
import type { ContractSnapshot } from '@nlightn22/event-contracts';
import type { RequestContext } from '@vendure/core';
import type { Contract } from '@mivend/plugin-counterparty';

import { ContractCommandBuilder } from '../../contract-command.builder';
import {
    CONTRACT_COMMANDS_TOPIC,
    contractMessageKey,
    encodeContractCommand,
} from '../../contract-command.codec';
import { toContractCommandPayload } from '../../contract-command.payload';

const ctx = {} as RequestContext;
const refs = { counterpartyErpId: 'cp-erp-1', currencyId: 'cur-1' };
const contract = {
    uuid: '11111111-1111-4111-8111-111111111111',
    erpId: null,
    number: '0000042',
    version: 3,
    name: 'Supply',
    counterpartyId: '7',
    organizationId: 'org-1',
    priceTypeId: 'pt-1',
    paymentKind: 'bank',
    paymentDelayDays: 14,
    brandManufacturerId: null,
    contractType: 'type-1',
    contractKind: 'kind-1',
    settlementMode: 'by-orders',
    currency: 'RUB',
    contractDate: '2026-01-10',
    isActive: true,
    creditLimit: '1000',
    debtDaysLimit: 30,
    creditChangeVersion: null,
} as unknown as Contract;

const decode = (
    c: Contract,
    r = refs,
): {
    envelope: ReturnType<typeof fromBinary<typeof ContractCommandSchema>>;
    snapshot: ContractSnapshot;
} => {
    const payload = toContractCommandPayload(c, r, 'ev-1', new Date(0));
    const envelope = fromBinary(ContractCommandSchema, encodeContractCommand(payload));
    return { envelope, snapshot: envelope.command.value as ContractSnapshot };
};

describe('contract command payload', () => {
    it('maps a create with every field 1C needs and round-trips through the protobuf contract', () => {
        const { envelope, snapshot } = decode(contract);
        expect(envelope).toMatchObject({ eventId: 'ev-1', uuid: contract.uuid, version: 3n });
        expect(envelope.erpId).toBeUndefined();
        expect(envelope.command.case).toBe('contractSnapshot');
        expect(snapshot).toMatchObject({
            name: 'Supply',
            counterpartyId: 'cp-erp-1',
            organizationId: 'org-1',
            number: 42n,
            priceTypeId: 'pt-1',
            paymentKind: 'bank',
            paymentDelayDays: 14,
            contractType: 'type-1',
            contractKind: 'kind-1',
            settlementMode: 'by-orders',
            currencyId: 'cur-1',
            isActive: true,
        });
        expect(snapshot.contractDate?.seconds).toBe(BigInt(Date.UTC(2026, 0, 10) / 1000));
    });

    it('sends the credit fields only for values written by an approved limit change', () => {
        const { snapshot } = decode({ ...contract, creditChangeVersion: 3 } as Contract);
        expect(snapshot.creditLimit).toBe('1000');
        expect(snapshot.debtDaysLimit).toBe(30);
    });

    it('a days-only change on a contract with no known limit leaves the limit unset, never 0 (0 switches the control off)', () => {
        const { snapshot } = decode({
            ...contract,
            creditChangeVersion: 3,
            creditLimit: null,
            debtDaysLimit: 14,
        } as Contract);
        expect(snapshot.creditLimit).toBeUndefined();
        expect(snapshot.debtDaysLimit).toBe(14);
    });

    it('sends an explicit zero limit and zero days, which switch the controls off', () => {
        const { snapshot } = decode({
            ...contract,
            creditChangeVersion: 3,
            creditLimit: '0.00',
            debtDaysLimit: 0,
        } as Contract);
        expect(snapshot.creditLimit).toBe('0.00');
        expect(snapshot.debtDaysLimit).toBe(0);
    });

    it('never sends the ERP-owned credit fields on a plain create or edit', () => {
        for (const c of [contract, { ...contract, erpId: 'erp-9' } as Contract]) {
            const { snapshot } = decode(c);
            expect(snapshot.creditLimit).toBeUndefined();
            expect(snapshot.debtDaysLimit).toBeUndefined();
        }
    });

    it('leaves an absent value unset instead of sending an empty one', () => {
        const { snapshot } = decode({
            ...contract,
            brandManufacturerId: null,
            paymentDelayDays: null,
        } as Contract);
        expect(snapshot.brandManufacturerId).toBeUndefined();
        expect(snapshot.paymentDelayDays).toBeUndefined();
    });

    it('on an edit of an ERP-held contract omits the fields the ERP refuses to change', () => {
        const { envelope, snapshot } = decode({ ...contract, erpId: 'erp-9' } as Contract);
        expect(envelope.erpId).toBe('erp-9');
        expect(snapshot.contractKind).toBeUndefined();
        expect(snapshot.settlementMode).toBeUndefined();
        expect(snapshot.currencyId).toBeUndefined();
        expect(snapshot.organizationId).toBe('org-1');
    });

    it('sends the deletion mark as is_active false', () => {
        expect(decode({ ...contract, isActive: false } as Contract).snapshot.isActive).toBe(false);
    });

    it('keys the message by the ERP id, by the uuid until the ERP issues one', () => {
        expect(contractMessageKey(toContractCommandPayload(contract, refs, 'e', new Date(0)))).toBe(
            contract.uuid,
        );
        expect(
            contractMessageKey(
                toContractCommandPayload(
                    { ...contract, erpId: 'erp-9' } as Contract,
                    refs,
                    'e',
                    new Date(0),
                ),
            ),
        ).toBe('erp-9');
    });

    it('refuses a field outside the contract and publishes to the contract topic', () => {
        expect(() => encodeContractCommand({ uuid: 'u', unknownField: 1 })).toThrow();
        expect(CONTRACT_COMMANDS_TOPIC).toBe('mivend.contract.commands.v1');
    });
});

describe('ContractCommandBuilder', () => {
    const findContract = vi.fn();
    const findCounterparty = vi.fn();
    const idOf = vi.fn();
    const gateway = { hasEntryAtOrAbove: vi.fn(), skipOlderWaiting: vi.fn() };
    let builder: ContractCommandBuilder;

    beforeEach(() => {
        vi.clearAllMocks();
        findContract.mockResolvedValue(contract);
        findCounterparty.mockResolvedValue({ erpId: 'cp-erp-1' });
        idOf.mockResolvedValue('cur-1');
        gateway.hasEntryAtOrAbove.mockResolvedValue(false);
        const connection = {
            getRepository: (_c: unknown, entity: { name: string }) => ({
                findOne: entity.name === 'Contract' ? findContract : findCounterparty,
            }),
        };
        builder = new ContractCommandBuilder(
            connection as never,
            gateway as never,
            { idOf } as never,
        );
    });

    it('sends the current record at its version and supersedes older waiting rows', async () => {
        const result = await builder.build(ctx, contract.uuid);
        expect(result.kind).toBe('send');
        if (result.kind !== 'send') return;
        expect(result.events[0].payload).toMatchObject({ uuid: contract.uuid, version: '3' });
        expect(gateway.skipOlderWaiting).toHaveBeenCalledWith(
            ctx,
            'contract.changed',
            contract.uuid,
            3,
        );
    });

    it('is a no-op for a version already pending or published', async () => {
        gateway.hasEntryAtOrAbove.mockResolvedValue(true);
        expect((await builder.build(ctx, contract.uuid)).kind).toBe('noop');
        expect(gateway.skipOlderWaiting).not.toHaveBeenCalled();
    });

    it.each([
        ['the contract is gone', () => findContract.mockResolvedValue(null), 'not found'],
        [
            'the counterparty is gone',
            () => findCounterparty.mockResolvedValue(null),
            'no counterparty',
        ],
        ['the currency is not synced', () => idOf.mockResolvedValue(null), 'not synced'],
    ])('records a skip with a reason when %s', async (_name, arrange, reason) => {
        arrange();
        expect(await builder.build(ctx, contract.uuid)).toMatchObject({
            kind: 'skip',
            reason: expect.stringContaining(reason),
        });
    });
});
