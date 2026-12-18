export interface IWorkSpaceRepository {
    hasCompletedProfile(workSpaceId: string): Promise<boolean>;
}
