import { Column, Entity, PrimaryColumn } from 'typeorm';

// One row (id 1): the size of the uniqueness table as the background pass last counted it.
@Entity()
export class TerritoryProductSize {
    @PrimaryColumn({ type: 'int' })
    id!: number;

    @Column({ type: 'int' })
    totalRows!: number;

    @Column({ type: 'int' })
    countedPairs!: number;

    @Column({ type: 'int', nullable: true })
    largestTerritoryId!: number | null;

    @Column({ type: 'int' })
    largestPairs!: number;

    @Column({ type: 'timestamp' })
    measuredAt!: Date;
}
