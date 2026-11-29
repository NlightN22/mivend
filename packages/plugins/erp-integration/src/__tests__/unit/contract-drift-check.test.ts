import { describe, expect, it } from 'vitest';

import { ContractDriftInput, evaluateContractDrift } from '../../contract-drift-check';

const base: ContractDriftInput = {
    pinned: '1.2.0',
    installed: '1.2.0',
    latest: '1.2.0',
    registryError: null,
    ci: false,
    contractStreams: ['order-changed', 'legacy-stream'],
    handledStreams: ['order-changed'],
    ignoredStreams: ['legacy-stream'],
};

describe('evaluateContractDrift', () => {
    it('passes when the pin is latest and every stream is handled or ignored', () => {
        expect(evaluateContractDrift(base)).toEqual({ exitCode: 0, errors: [], warnings: [] });
    });

    it('fails on a stream that is neither handled nor ignored', () => {
        const result = evaluateContractDrift({
            ...base,
            contractStreams: [...base.contractStreams, 'new-stream'],
        });
        expect(result.exitCode).toBe(1);
        expect(result.errors.join()).toContain('new-stream');
    });

    it('fails on any lag behind the latest version, even a patch', () => {
        const result = evaluateContractDrift({ ...base, latest: '1.2.1' });
        expect(result.exitCode).toBe(1);
        expect(result.errors.join()).toContain('1.2.1');
    });

    it('fails when the installed package differs from the pin', () => {
        expect(evaluateContractDrift({ ...base, installed: '1.1.0' }).exitCode).toBe(1);
    });

    it('fails in CI when the registry is unreachable', () => {
        const result = evaluateContractDrift({
            ...base,
            latest: null,
            registryError: 'E401',
            ci: true,
        });
        expect(result.exitCode).toBe(1);
        expect(result.errors.join()).toContain('E401');
    });

    it('only warns locally when the registry is unreachable', () => {
        const result = evaluateContractDrift({ ...base, latest: null, registryError: 'E401' });
        expect(result.exitCode).toBe(0);
        expect(result.warnings).toHaveLength(1);
    });

    it('still fails locally on an unclassified stream when the registry is unreachable', () => {
        const result = evaluateContractDrift({ ...base, latest: null, contractStreams: ['x'] });
        expect(result.exitCode).toBe(1);
    });
});
