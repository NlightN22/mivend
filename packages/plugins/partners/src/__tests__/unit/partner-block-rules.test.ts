import { describe, expect, it } from 'vitest';

import {
    BLOCK_LEVELS,
    canRemoveBlock,
    deriveSetterLevel,
    type BlockLevel,
} from '../../risk/block-rules';

describe('derived setter level', () => {
    it('security right wins, then the owner, then a head above the owner', () => {
        expect(
            deriveSetterLevel({ hasSecurityRight: true, isOwner: true, ownerInTeam: true }),
        ).toBe('security');
        expect(
            deriveSetterLevel({ hasSecurityRight: false, isOwner: true, ownerInTeam: true }),
        ).toBe('manager');
        expect(
            deriveSetterLevel({ hasSecurityRight: false, isOwner: false, ownerInTeam: true }),
        ).toBe('head');
        expect(
            deriveSetterLevel({ hasSecurityRight: false, isOwner: false, ownerInTeam: false }),
        ).toBeNull();
    });
});

describe('removal matrix', () => {
    const subordinates = new Set(['sub', 'me']);
    const actor = (
        level: BlockLevel | null,
        id = 'me',
    ): { administratorId: string; level: BlockLevel | null; teamIds: ReadonlySet<string> } => ({
        administratorId: id,
        level,
        teamIds: subordinates,
    });

    it.each<[BlockLevel, string, BlockLevel | null, boolean]>([
        ['manager', 'me', 'manager', true],
        ['manager', 'other', 'manager', false],
        ['manager', 'sub', 'head', true],
        ['manager', 'me', 'head', true],
        ['manager', 'outsider', 'head', false],
        ['head', 'sub', 'head', true],
        ['head', 'peer', 'head', false],
        ['head', 'me', 'head', true],
        ['head', 'me', 'manager', false],
        ['security', 'me', 'head', false],
        ['security', 'me', 'manager', false],
        ['manager', 'x', 'security', true],
        ['head', 'x', 'security', true],
        ['security', 'me', 'security', true],
        ['security', 'other', 'security', false],
        ['manager', 'me', null, false],
    ])('block %s set by %s removed by %s = %s', (level, setter, remover, expected) => {
        expect(canRemoveBlock({ level, setByAdministratorId: setter }, actor(remover))).toBe(
            expected,
        );
    });

    it('covers every level pair', () => {
        expect(BLOCK_LEVELS).toHaveLength(3);
    });
});
