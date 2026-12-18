import {describe, it, expect} from 'vitest';
import {isSameOriginRequest} from './sameOrigin';

// route handler ที่ใช้ cookie (เช่น ออกจากระบบ) ตรวจ Origin เท่ากับที่ server action ของ Next ทำ — host จาก x-forwarded-host ก่อน แล้ว host
const request = (headers: Record<string, string>) => new Request('http://web-1:3000/api/auth/sign-out', {method: 'POST', headers});

describe('isSameOriginRequest', () => {
    it('accepts a request whose Origin matches the Host', () => {
        expect(isSameOriginRequest(request({origin: 'https://dorm.codenormal.com', host: 'dorm.codenormal.com'}))).toBe(true);
    });

    it('uses x-forwarded-host before Host behind a proxy', () => {
        expect(isSameOriginRequest(request({origin: 'https://localhost', host: 'web-1:3000', 'x-forwarded-host': 'localhost'}))).toBe(true);
    });

    it('rejects a request from another site', () => {
        expect(isSameOriginRequest(request({origin: 'https://evil.example', host: 'dorm.codenormal.com'}))).toBe(false);
    });

    it('rejects a request without an Origin', () => {
        expect(isSameOriginRequest(request({host: 'dorm.codenormal.com'}))).toBe(false);
    });

    it('rejects a malformed Origin', () => {
        expect(isSameOriginRequest(request({origin: 'null', host: 'dorm.codenormal.com'}))).toBe(false);
    });
});
