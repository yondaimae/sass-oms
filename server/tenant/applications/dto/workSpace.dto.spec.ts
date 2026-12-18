import {describe, it, expect} from 'vitest';
import {WorkSpaceProfileUpdateSchema} from './workSpace.dto';

// docs/fix/storage/client-supplied-logo-avatar-url.md — action parse ผ่าน schema นี้ URL จาก client ต้องหลุดทิ้ง
describe('WorkSpaceProfileUpdateSchema', () => {
    it('strips a client-supplied logoUrl', async () => {
        const parsed = await WorkSpaceProfileUpdateSchema.parseAsync({
            name: 'My Dorm', logoPath: 'logos/ws-1/a.png', logoUrl: 'https://evil.example/track.png',
        });
        expect(parsed).not.toHaveProperty('logoUrl');
        expect(parsed.logoPath).toBe('logos/ws-1/a.png');
    });
});
