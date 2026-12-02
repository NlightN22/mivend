import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import { ObjectPropertyStreamHandler } from '../../handlers/object-property.handler';
import {
    MultiplePropertyValueStreamHandler,
    ObjectPropertyValueStreamHandler,
} from '../../handlers/object-property-value.handler';
import { PropertyValuesStreamHandler } from '../../handlers/property-values.handler';

const ctx = {} as RequestContext;

function setup(stored: unknown = null) {
    const repo = {
        upsert: vi.fn().mockResolvedValue(undefined),
        findOne: vi.fn().mockResolvedValue(stored),
    };
    const connection = { getRepository: vi.fn().mockReturnValue(repo) };
    const links = {
        relinkOwner: vi.fn().mockResolvedValue(undefined),
        relinkReferencing: vi.fn().mockResolvedValue(undefined),
        relinkReferencingValue: vi.fn().mockResolvedValue(undefined),
    };
    return { repo, connection: connection as never, links: links as never, spies: links };
}

describe('PropertyValuesStreamHandler', () => {
    const productSet = {
        owner: { id: 'p', type: 'Справочник.Номенклатура' },
        rows: [{ property: { id: 'pr' }, referenceValue: { id: 'v' } }],
    };

    it('replaces the stored set and relinks the owner', async () => {
        const { repo, connection, links, spies } = setup();
        await new PropertyValuesStreamHandler(connection, links).apply(ctx, 'p', productSet);
        expect(repo.upsert).toHaveBeenCalledWith(
            {
                ownerId: 'p',
                ownerType: 'Справочник.Номенклатура',
                rows: [{ propertyId: 'pr', valueId: 'v' }],
            },
            ['ownerId'],
        );
        expect(spies.relinkOwner).toHaveBeenCalledWith(ctx, 'p');
    });

    it('stores an empty set for a tombstone so the links are cleared', async () => {
        const { repo, connection, links, spies } = setup();
        await new PropertyValuesStreamHandler(connection, links).apply(ctx, 'p', {
            ...productSet,
            isDeleted: true,
        });
        expect(repo.upsert).toHaveBeenCalledWith(expect.objectContaining({ rows: [] }), [
            'ownerId',
        ]);
        expect(spies.relinkOwner).toHaveBeenCalledWith(ctx, 'p');
    });

    it('stores but does not link a set of another owner type', async () => {
        const { repo, connection, links, spies } = setup();
        await new PropertyValuesStreamHandler(connection, links).apply(ctx, 'x', {
            owner: { id: 'x', type: 'Справочник.Другой' },
            rows: [],
        });
        expect(repo.upsert).toHaveBeenCalled();
        expect(spies.relinkOwner).not.toHaveBeenCalled();
    });
});

describe('ObjectPropertyStreamHandler', () => {
    it('stores the property name and relinks the sets that mention it', async () => {
        const { repo, connection, links, spies } = setup();
        await new ObjectPropertyStreamHandler(connection, links).apply(ctx, 'pr', {
            description: ' Type ',
            isActive: true,
        });
        expect(repo.upsert).toHaveBeenCalledWith({ entityId: 'pr', name: 'Type', isActive: true }, [
            'entityId',
        ]);
        expect(spies.relinkReferencing).toHaveBeenCalledWith(ctx, { propertyId: 'pr' });
    });

    it('does nothing when a redelivered event changes nothing', async () => {
        const { repo, connection, links, spies } = setup({
            entityId: 'pr',
            name: 'Type',
            isActive: true,
        });
        await new ObjectPropertyStreamHandler(connection, links).apply(ctx, 'pr', {
            description: 'Type',
            isActive: true,
        });
        expect(repo.upsert).not.toHaveBeenCalled();
        expect(spies.relinkReferencing).not.toHaveBeenCalled();
    });

    it('marks a deleted property inactive and keeps its name', async () => {
        const { repo, connection, links } = setup({ entityId: 'pr', name: 'Type', isActive: true });
        await new ObjectPropertyStreamHandler(connection, links).apply(ctx, 'pr', {
            isActive: true,
            isDeleted: true,
        });
        expect(repo.upsert).toHaveBeenCalledWith(
            { entityId: 'pr', name: 'Type', isActive: false },
            ['entityId'],
        );
    });
});

describe('value handlers', () => {
    it('keeps the owning property of a plain value and relinks through its multiples', async () => {
        const { repo, connection, links, spies } = setup();
        await new ObjectPropertyValueStreamHandler(connection, links).apply(ctx, 'v', {
            description: 'Synthetic',
            isActive: true,
            ownerId: 'pr',
        });
        expect(repo.upsert).toHaveBeenCalledWith(
            { entityId: 'v', propertyId: 'pr', name: 'Synthetic', isActive: true, memberIds: null },
            ['entityId'],
        );
        expect(spies.relinkReferencingValue).toHaveBeenCalledWith(ctx, 'v');
    });

    it('keeps the members of a multiple value in order', async () => {
        const { repo, connection, links } = setup();
        await new MultiplePropertyValueStreamHandler(connection, links).apply(ctx, 'm', {
            description: 'Combined',
            isActive: true,
            propertyValues: [{ propertyValueId: 'a' }, { propertyValueId: 'b' }, {}],
        });
        expect(repo.upsert).toHaveBeenCalledWith(
            {
                entityId: 'm',
                propertyId: null,
                name: 'Combined',
                isActive: true,
                memberIds: ['a', 'b'],
            },
            ['entityId'],
        );
    });

    it('does not relink when the stored value is identical', async () => {
        const stored = {
            entityId: 'v',
            propertyId: 'pr',
            name: 'S',
            isActive: true,
            memberIds: null,
        };
        const { repo, connection, links, spies } = setup(stored);
        await new ObjectPropertyValueStreamHandler(connection, links).apply(ctx, 'v', {
            description: 'S',
            isActive: true,
            ownerId: 'pr',
        });
        expect(repo.upsert).not.toHaveBeenCalled();
        expect(spies.relinkReferencingValue).not.toHaveBeenCalled();
    });
});
