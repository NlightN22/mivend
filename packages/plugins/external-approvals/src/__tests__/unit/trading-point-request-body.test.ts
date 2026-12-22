import { describe, expect, it } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import { approvalBodyViolations } from '../../request-contract/request-contract';
import {
    buildTradingPointBody,
    changedFields,
} from '../../trading-point/trading-point-request-body';

const current = {
    name: 'Site',
    address: 'Test Street 1',
    latitude: 1,
    longitude: 2,
    workingHours: null,
    contactName: 'Ivan',
    contactPhone: '+70000000000',
};

describe('trading point approval body', () => {
    it('sends only the fields that differ', () => {
        const changes = changedFields(current, {
            ...current,
            address: 'Test Street 2',
            latitude: 3,
            contactName: undefined,
        });

        expect(changes).toEqual([
            { field: 'address', old: 'Test Street 1', new: 'Test Street 2' },
            { field: 'coordinates', old: '1, 2', new: '3, 2' },
        ]);
    });

    it('reads a removed contact as removed name and phone', () => {
        const changes = changedFields(current, { ...current, contactName: null });

        expect(changes.map(c => [c.field, c.new])).toEqual([
            ['contactName', null],
            ['contactPhone', null],
        ]);
    });

    it.each([['m1'], [null]])('passes the request contract with manager %s', managerErpId => {
        const body = buildTradingPointBody(
            {
                changeUuid: '11111111-1111-4111-8111-111111111111',
                initiator: { id: '7', name: 'Portal User' },
                managerErpId,
                point: { id: 'p', name: 'Site' },
                client: { id: 3, erpId: 'c', name: 'Client' },
                changes: [{ field: 'name', old: 'Site', new: 'Shop' }],
            },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );

        expect(approvalBodyViolations(body)).toEqual([]);
        expect('participants' in body).toBe(managerErpId !== null);
    });
});

describe('Work 7.0.0 links (trading-point.change)', () => {
    it('names the counterparty and the trading point', () => {
        const body = buildTradingPointBody(
            {
                changeUuid: '11111111-1111-4111-8111-111111111111',
                initiator: { id: '7', name: 'Portal User' },
                managerErpId: 'm1',
                point: { id: 'p', name: 'Site' },
                client: { id: 3, erpId: 'c', name: 'Client' },
                changes: [],
            },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expectLinkKinds(body, ['counterparty', 'trading-point', 'document']);
    });
});
