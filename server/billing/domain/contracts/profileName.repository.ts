export interface IProfileNameRepository {
    findNamesByIds(ids: string[]): Promise<{ id: string; fullName: string }[]>;
}
