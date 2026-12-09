import { MigrationInterface, QueryRunner } from 'typeorm';

// Provider tokens are no longer kept: the approvals read is server to server with an API key.
export class OidcSessionDropProviderTokens1791803900000 implements MigrationInterface {
    name = 'OidcSessionDropProviderTokens1791803900000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "oidc_session_token" DROP COLUMN "refreshToken"`);
        await queryRunner.query(
            `ALTER TABLE "oidc_session_token" DROP COLUMN "accessTokenExpiresAt"`,
        );
        await queryRunner.query(`ALTER TABLE "oidc_session_token" DROP COLUMN "accessToken"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "oidc_session_token" ADD "accessToken" text`);
        await queryRunner.query(
            `ALTER TABLE "oidc_session_token" ADD "accessTokenExpiresAt" TIMESTAMP WITH TIME ZONE`,
        );
        await queryRunner.query(`ALTER TABLE "oidc_session_token" ADD "refreshToken" text`);
    }
}
