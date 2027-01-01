import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { EntityVersionScopeRegistry, EntityVisibilityFilter } from '@mivend/plugin-versioning';
import { createTestConnection, dropTestSchema } from 'shared';

import { EntityVersionScopeRegistrar } from '../../entity-version-scope.registrar';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the journal of members and assignees follows the scope of their territory.
let f: Fixture;
let filters: Record<string, EntityVisibilityFilter>;
let own: number;
let foreign: number;
let ownPartnerMember: string;
let foreignPartnerMember: string;
let ownAssignee: string;
let foreignAssignee: string;

beforeAll(async () => {
    f = await createFixture('territories_journal_scope');
    filters = {};
    const registry = {
        register: (name: string, filter: EntityVisibilityFilter) => (filters[name] = filter),
    } as unknown as EntityVersionScopeRegistry;
    new EntityVersionScopeRegistrar(
        registry,
        createTestConnection(f.dataSource),
        f.read,
    ).onApplicationBootstrap();
});

beforeEach(async () => {
    await f.reset();
    own = Number((await f.territory('own', 'dept-1', 'b2b')).id);
    foreign = Number((await f.territory('foreign', 'dept-1', 'b2c')).id);
    const assignees = f.dataSource.getRepository(TerritoryAssignee);
    ownAssignee = String(
        (
            await assignees.save(
                new TerritoryAssignee({
                    territoryId: own,
                    administratorId: '3',
                    validFrom: '2020-01-01',
                    validTo: null,
                }),
            )
        ).id,
    );
    foreignAssignee = String(
        (
            await assignees.save(
                new TerritoryAssignee({
                    territoryId: foreign,
                    administratorId: '4',
                    validFrom: '2020-01-01',
                    validTo: null,
                }),
            )
        ).id,
    );
    const partnerMember = async (territoryId: number, channelId: number): Promise<string> => {
        const partner = await f.partners.partner(`p${territoryId}`);
        return String(
            (
                await f.dataSource.getRepository(PartnerTerritoryMember).save(
                    new PartnerTerritoryMember({
                        territoryId,
                        partnerId: Number(partner.id),
                        channelId,
                        kind: 'primary',
                        validFrom: '2020-01-01',
                        validTo: null,
                    }),
                )
            ).id,
        );
    };
    ownPartnerMember = await partnerMember(own, Number((await f.channel('b2b')).id));
    foreignPartnerMember = await partnerMember(foreign, Number((await f.channel('b2c')).id));
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory journal visibility', () => {
    it('a manager sees the journal of the served territory, its members and assignees only', async () => {
        f.state.scope = { kind: 'own', administratorId: '3' };
        expect([...(await filters.Territory(f.ctx, [String(own), String(foreign)]))]).toEqual([
            String(own),
        ]);
        expect([
            ...(await filters.PartnerTerritoryMember(f.ctx, [
                ownPartnerMember,
                foreignPartnerMember,
            ])),
        ]).toEqual([ownPartnerMember]);
        expect([
            ...(await filters.TerritoryAssignee(f.ctx, [ownAssignee, foreignAssignee])),
        ]).toEqual([ownAssignee]);
    });

    it('a transfer request is visible through its source or its target territory', async () => {
        const c = await f.counterparty(true);
        await f.members.add(f.ctx, own, [Number(c.id)], '2020-01-01');
        const transfer = String(
            (
                await f.transfers.create(f.ctx, {
                    fromTerritoryId: String(own),
                    toTerritoryId: String((await f.territory('target', 'dept-1', 'b2b', '2')).id),
                    counterpartyIds: [String(c.id)],
                    reason: 'Rebalance',
                    effectiveDate: '2099-01-01',
                })
            ).id,
        );
        f.state.scope = { kind: 'own', administratorId: '3' };
        expect((await filters.TerritoryTransferRequest(f.ctx, [transfer])).size).toBe(1);
        f.state.scope = { kind: 'own', administratorId: '9' };
        expect((await filters.TerritoryTransferRequest(f.ctx, [transfer, 'x'])).size).toBe(0);
    });

    it('scope all sees everything and a malformed id is never visible', async () => {
        f.state.scope = { kind: 'all', administratorId: '1' };
        expect((await filters.Territory(f.ctx, [String(own), String(foreign), 'x'])).size).toBe(2);
        expect((await filters.PartnerTerritoryMember(f.ctx, ['x', '99999'])).size).toBe(0);
    });
});
