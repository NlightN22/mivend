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
        delete: vi.fn().mockResolvedValue(undefined),
        findOne: vi.fn().mockResolvedValue(stored),
    };
    const connection = { getRepository: vi.fn().mockReturnValue(repo) };
    const links = {
        relinkOwner: vi.fn().mockResolvedValue(undefined),
        enqueueProperty: vi.fn().mockResolvedValue(undefined),
        enqueueValue: vi.fn().mockResolvedValue(undefined),
    };
    const typed = { replaceOwner: vi.fn().mockResolvedValue(undefined) };
    return {
        repo,
        connection: connection as never,
        links: links as never,
        spies: links,
        typed: typed as never,
        typedSpy: typed,
    };
}

describe('PropertyValuesStreamHandler', () => {
    const productSet = {
        owner: { id: 'p', type: 'Справочник.Номенклатура' },
        rows: [{ property: { id: 'pr' }, referenceValue: { id: 'v' } }],
    };

    it('replaces the stored set and relinks the owner', async () => {
        const { repo, connection, links, spies, typed, typedSpy } = setup();
        await new PropertyValuesStreamHandler(connection, links, typed).apply(ctx, 'p', productSet);
        expect(repo.upsert).toHaveBeenCalledWith(
            {
                ownerId: 'p',
                ownerType: 'Справочник.Номенклатура',
                rows: [{ propertyId: 'pr', valueId: 'v' }],
            },
            ['ownerId'],
        );
        expect(spies.relinkOwner).toHaveBeenCalledWith(ctx, 'p');
        expect(typedSpy.replaceOwner).toHaveBeenCalledWith(ctx, 'p', []);
    });

    it('replaces the typed rows with the number, string and boolean rows', async () => {
        const { connection, links, typed, typedSpy } = setup();
        await new PropertyValuesStreamHandler(connection, links, typed).apply(ctx, 'p', {
            ...productSet,
            rows: [...productSet.rows, { property: { id: 'n' }, numberValue: 3 }],
        });
        const rows = typedSpy.replaceOwner.mock.calls[0][2];
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ propertyId: 'n', kind: 'number', numberValue: '3' });
    });

    it('keeps no set for a tombstone and clears the links', async () => {
        const { repo, connection, links, spies, typed, typedSpy } = setup();
        await new PropertyValuesStreamHandler(connection, links, typed).apply(ctx, 'p', {
            ...productSet,
            isDeleted: true,
        });
        expect(repo.upsert).not.toHaveBeenCalled();
        expect(repo.delete).toHaveBeenCalledWith({ ownerId: 'p' });
        expect(typedSpy.replaceOwner).toHaveBeenCalledWith(ctx, 'p', []);
        expect(spies.relinkOwner).toHaveBeenCalledWith(ctx, 'p');
    });

    it('keeps nothing and does not link a set of another owner type', async () => {
        const { repo, connection, links, spies, typed, typedSpy } = setup();
        await new PropertyValuesStreamHandler(connection, links, typed).apply(ctx, 'x', {
            owner: { id: 'x', type: 'Справочник.Другой' },
            rows: [],
        });
        expect(repo.upsert).not.toHaveBeenCalled();
        expect(repo.delete).toHaveBeenCalledWith({ ownerId: 'x' });
        expect(spies.relinkOwner).not.toHaveBeenCalled();
        expect(typedSpy.replaceOwner).toHaveBeenCalledWith(ctx, 'x', []);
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
        expect(spies.enqueueProperty).toHaveBeenCalledWith(ctx, 'pr');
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
        expect(spies.enqueueProperty).not.toHaveBeenCalled();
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
        expect(spies.enqueueValue).toHaveBeenCalledWith(ctx, 'v');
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
        expect(spies.enqueueValue).not.toHaveBeenCalled();
    });
});
