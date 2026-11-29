import { compareContractVersions } from './contract-version-drift';

export interface ContractDriftInput {
    pinned: string;
    installed: string;
    latest: string | null;
    registryError: string | null;
    ci: boolean;
    contractStreams: readonly string[];
    handledStreams: readonly string[];
    ignoredStreams: readonly string[];
}

export interface ContractDriftResult {
    exitCode: 0 | 1;
    errors: string[];
    warnings: string[];
}

export function evaluateContractDrift(input: ContractDriftInput): ContractDriftResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (input.installed !== input.pinned) {
        errors.push(
            `Installed ${input.installed} differs from the pin ${input.pinned}; run pnpm install.`,
        );
    }

    if (input.latest === null) {
        const message = `Could not read the latest published version (${input.registryError ?? 'no answer'}); check the registry token and network.`;
        (input.ci ? errors : warnings).push(message);
    } else if (compareContractVersions(input.pinned, input.latest).status !== 'UP_TO_DATE') {
        errors.push(
            `Pinned at ${input.pinned}, the registry has ${input.latest}; bump the pin and re-check handler field names (a new upstream release always turns this red: whoever sees it bumps the pin in a one-line commit).`,
        );
    }

    const classified = new Set([...input.handledStreams, ...input.ignoredStreams]);
    const unclassified = input.contractStreams.filter(stream => !classified.has(stream));
    if (unclassified.length > 0) {
        errors.push(
            `Streams neither handled nor ignored: ${unclassified.join(', ')}. Add a handler or an entry with a reason to ignored-contract-streams.ts.`,
        );
    }

    return { exitCode: errors.length > 0 ? 1 : 0, errors, warnings };
}
