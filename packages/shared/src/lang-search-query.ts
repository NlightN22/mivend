import { searchVariants } from './lang-search';

export interface LangSearchSql {
    // Rows whose key contains a variant (exact and prefix hits included).
    where: string;
    // 0 exact, 1 prefix, 2 contains: the SQL twin of rankMatch.
    rank: string;
    params: Record<string, string[]>;
}

// keySql is a fixed column holding foldKey output; null when the query folds to nothing.
export function langSearchSql(
    keySql: string,
    query: string,
    prefix = 'lang',
): LangSearchSql | null {
    const variants = searchVariants(query);
    if (variants.length === 0) return null;
    const exact = `${prefix}Exact`;
    const starts = `${prefix}Prefix`;
    const contains = `${prefix}Contains`;
    return {
        where: `${keySql} LIKE ANY(:${contains})`,
        rank: `CASE WHEN ${keySql} = ANY(:${exact}) THEN 0 WHEN ${keySql} LIKE ANY(:${starts}) THEN 1 ELSE 2 END`,
        params: {
            [exact]: variants,
            [starts]: variants.map(v => `${v}%`),
            [contains]: variants.map(v => `%${v}%`),
        },
    };
}
