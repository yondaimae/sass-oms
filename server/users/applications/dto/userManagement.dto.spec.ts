import {describe, it, expect} from 'vitest';
import {userInviteSchema, userRoleChangeSchema} from './userManagement.dto';

const invite = (roleId: string) => ({email: 'a@b.co', firstName: 'A', lastName: 'B', roleId});

// role ที่ tenant ตั้งให้สมาชิกได้มีแค่ OWNER/OPERATOR — USER ไม่มี permission ใช้งานจริง, SUPER_ADMIN เป็น platform-level
describe('assignable roles', () => {
    it('allows inviting an OWNER or an OPERATOR', () => {
        expect(userInviteSchema.safeParse(invite('OWNER')).success).toBe(true);
        expect(userInviteSchema.safeParse(invite('OPERATOR')).success).toBe(true);
    });

    it('rejects inviting a USER or a SUPER_ADMIN', () => {
        expect(userInviteSchema.safeParse(invite('USER')).success).toBe(false);
        expect(userInviteSchema.safeParse(invite('SUPER_ADMIN')).success).toBe(false);
    });

    it('rejects changing a member to USER', () => {
        expect(userRoleChangeSchema.safeParse({membershipId: 'm1', roleId: 'USER'}).success).toBe(false);
        expect(userRoleChangeSchema.safeParse({membershipId: 'm1', roleId: 'OPERATOR'}).success).toBe(true);
    });
});
