import {describe, it, expect} from 'vitest';
import {ProfileUpdateSchema} from './profile.dto';

// docs/fix/storage/client-supplied-logo-avatar-url.md — action parse ผ่าน schema นี้ URL จาก client ต้องหลุดทิ้ง
describe('ProfileUpdateSchema', () => {
    it('strips a client-supplied avatarUrl', async () => {
        const parsed = await ProfileUpdateSchema.parseAsync({
            firstName: 'A', lastName: 'B', avatarPath: 'avatars/p-1/a.png', avatarUrl: 'https://evil.example/track.png',
        });
        expect(parsed).not.toHaveProperty('avatarUrl');
        expect(parsed.avatarPath).toBe('avatars/p-1/a.png');
    });
});
