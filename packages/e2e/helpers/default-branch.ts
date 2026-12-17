import { execFileSync } from 'node:child_process';

// The default branch is not writable through the API (#286): it moves only via setDefaultBranch and is never cleared.
export function setDefaultBranchId(id: string | null): void {
    const value = id === null ? 'NULL' : `'${id.replace(/'/g, "''")}'`;
    execFileSync(
        'docker',
        [
            'exec',
            'docker-postgres-central-1',
            'psql',
            '-U',
            'postgres',
            '-d',
            process.env.E2E_DB_NAME ?? 'mivend_central',
            '-c',
            `UPDATE global_settings SET "customFieldsDefaultbranchid" = ${value}`,
        ],
        { encoding: 'utf8' },
    );
}
