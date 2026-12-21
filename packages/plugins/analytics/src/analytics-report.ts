export type ReportStatus = 'planned' | 'in_development' | 'available';

export interface AnalyticsReport {
    key: string;
    title: string;
    description: string;
    area: string;
    permission: string;
    // A second right the report needs beside `permission`.
    alsoPermission?: string;
    status: ReportStatus;
    note: string;
}
