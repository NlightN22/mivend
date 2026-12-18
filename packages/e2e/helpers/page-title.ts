// A page title with a glossary hint is named "<title> What is <term>?".
export function pageTitle(title: string): RegExp {
    const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${escaped}( [^?]+\\?)?$`);
}
