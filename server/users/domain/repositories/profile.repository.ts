import {ProfileEntity} from "@/server/users/domain/entities/profile.entity";

export interface IProfileRepository {
    create(props: { id: string; email: string; firstName: string; lastName: string }): Promise<{ id: string; fullName: string } | null>;

    findByEmail(email: string): Promise<{ id: string } | null>

    assignToMemberShip(profileId: string, workspaceId: string, roleId: string, tenantId: string): Promise<void>

    findById(id: string): Promise<{ id: string } | null>

    findProfileById(id: string): Promise<ProfileEntity | null>

    update(profile: ProfileEntity): Promise<ProfileEntity | null>

    findManyByIds(ids: string[]): Promise<ProfileEntity[]>
}
