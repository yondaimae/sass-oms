export interface IBillingConfigRepository {
    findByWorkSpaceId(workSpaceId: string): Promise<{ cutOffDay: number }>;
}
