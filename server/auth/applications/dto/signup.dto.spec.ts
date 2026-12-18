import {describe, it, expect} from 'vitest';
import {MessageKeyMap} from '@/messages';
import {signUpEmailSchema} from './signup.dto';

// APP-19 — docs/feature/launch/phase1-sales-launch.md § 6
const VALID = {email: 'owner@example.com', firstName: 'A', lastName: 'B', password: 'Password!1', confirmPassword: 'Password!1'};

describe('signUpEmailSchema', () => {
    it('Rule A: rejects mismatched confirmPassword on the server', async () => {
        const result = await signUpEmailSchema.safeParseAsync({...VALID, confirmPassword: 'Password!2'});

        expect(result.success).toBe(false);
        expect(result.error?.issues).toContainEqual(expect.objectContaining({
            path: ['confirmPassword'],
            message: MessageKeyMap.validate.invalidPasswordAndConfirmPassword,
        }));
    });

    it('Rule A: rejects a missing confirmPassword', async () => {
        const {confirmPassword: _, ...withoutConfirm} = VALID;
        const result = await signUpEmailSchema.safeParseAsync(withoutConfirm);

        expect(result.success).toBe(false);
    });

    it('accepts matching passwords', async () => {
        const result = await signUpEmailSchema.safeParseAsync(VALID);

        expect(result.success).toBe(true);
    });
});
