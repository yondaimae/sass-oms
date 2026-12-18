// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from 'vitest';
import {renderHook} from '@testing-library/react';
import {useShareEnvironment} from './useShareEnvironment';

// แชร์บน PC — docs/fix/billing/share-invoice-image-mobile.md (ส่วนเพิ่ม)
const stubPointer = (fine: boolean) => {
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
        matches: query === '(pointer: fine)' ? fine : false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    })));
};
const stubUserAgent = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);

describe('useShareEnvironment', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('treats a mouse pointer as a desktop', () => {
        stubPointer(true);
        expect(renderHook(() => useShareEnvironment()).result.current.isDesktop).toBe(true);
    });

    it('treats a touch pointer as a phone', () => {
        stubPointer(false);
        expect(renderHook(() => useShareEnvironment()).result.current.isDesktop).toBe(false);
    });

    it('falls back to the phone behaviour when matchMedia is unavailable', () => {
        vi.stubGlobal('matchMedia', undefined);
        expect(renderHook(() => useShareEnvironment()).result.current.isDesktop).toBe(false);
    });

    it('detects a Mac from the user agent', () => {
        stubPointer(true);
        stubUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15');
        expect(renderHook(() => useShareEnvironment()).result.current.isMac).toBe(true);
    });

    it('does not treat Windows as a Mac', () => {
        stubPointer(true);
        stubUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36');
        expect(renderHook(() => useShareEnvironment()).result.current.isMac).toBe(false);
    });
});
