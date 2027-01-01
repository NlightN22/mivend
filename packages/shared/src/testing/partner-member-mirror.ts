import type { DataSource } from 'typeorm';

// The mirror partner of a counterparty (the one the trigger creates), made on demand for tests that drive the real partner writers.
export async function mirrorPartnerOf(
    dataSource: DataSource,
    counterpartyId: number,
): Promise<number> {
    const [row] = await dataSource.query(
        `WITH found AS (SELECT "partnerId" FROM partner_counterparty
                         WHERE "counterpartyId" = $1 AND "validFrom" = DATE '1970-01-01'),
              made AS (INSERT INTO partner (uuid, number, name, status)
                       SELECT gen_random_uuid(), '7' || lpad($1::text, 8, '0'), 'mirror', 'active'
                        WHERE NOT EXISTS (SELECT 1 FROM found) RETURNING id),
              linked AS (INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom")
                         SELECT id, $1, DATE '1970-01-01' FROM made RETURNING "partnerId")
         SELECT "partnerId" AS id FROM found UNION ALL SELECT "partnerId" FROM linked`,
        [counterpartyId],
    );
    return Number(row.id);
}

// Every counterparty inserted afterwards gets its mirror partner and an open link, as a populated company would have.
export async function installCounterpartyPartnerMirror(dataSource: DataSource): Promise<void> {
    await dataSource.query(`CREATE OR REPLACE FUNCTION test_mirror_counterparty() RETURNS trigger AS $$
        DECLARE made int;
        BEGIN
            INSERT INTO partner (uuid, number, name, status)
                VALUES (gen_random_uuid(), '7' || lpad(NEW.id::text, 8, '0'), 'mirror', 'active')
                RETURNING id INTO made;
            INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom")
                VALUES (made, NEW.id, DATE '1970-01-01');
            RETURN NEW;
        END $$ LANGUAGE plpgsql`);
    await dataSource.query(
        `CREATE TRIGGER test_mirror_counterparty AFTER INSERT ON counterparty
         FOR EACH ROW EXECUTE FUNCTION test_mirror_counterparty()`,
    );
}

export interface SeedPartnerMember {
    territoryId: number;
    counterpartyId: number;
    channelId: number;
    kind?: 'primary' | 'product';
    validFrom: string;
    validTo?: string | null;
}

// Test seed: the partner member of a counterparty's mirror partner, written straight into the partner table (one primary per partner).
export async function seedPartnerMember(
    dataSource: DataSource,
    row: SeedPartnerMember,
): Promise<number> {
    const partnerId = await mirrorPartnerOf(dataSource, row.counterpartyId);
    const [saved] = await dataSource.query(
        `INSERT INTO partner_territory_member (uuid, "partnerId", "territoryId", "channelId", kind, "validFrom", "validTo")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING id`,
        [
            partnerId,
            row.territoryId,
            row.channelId,
            row.kind ?? 'primary',
            row.validFrom,
            row.validTo ?? null,
        ],
    );
    return saved ? Number(saved.id) : 0;
}
