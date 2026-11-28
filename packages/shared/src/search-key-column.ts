import { Column } from 'typeorm';

// Language-forgiving key (lang-search.ts) written only by the database trigger, never by the application.
export function SearchKeyColumn(): PropertyDecorator {
    return Column({ type: 'text', nullable: true, select: false, insert: false, update: false });
}
