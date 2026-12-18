export interface IBillingConfigRepository {
    findByWorkSpaceId(worksSpaceId: string): Promise<{ cutOffDay: number }>;
}
