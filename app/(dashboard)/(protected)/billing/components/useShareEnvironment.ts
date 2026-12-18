import {useSyncExternalStore} from "react";

// แยก PC (เมาส์) กับมือถือด้วย (pointer: fine) ไม่ใช่ user agent — PC คัดลอก/ดาวน์โหลดรูป มือถือแชร์รูป
// ฝั่ง server หรือ browser ที่ไม่มี matchMedia = มือถือ (พฤติกรรมเดิม) ดู docs/fix/billing/share-invoice-image-mobile.md
const POINTER_FINE = '(pointer: fine)';
const hasMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

const subscribePointer = (onChange: () => void) => {
    if (!hasMatchMedia()) return () => undefined;
    const media = window.matchMedia(POINTER_FINE);
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
};
const getIsDesktop = () => hasMatchMedia() && window.matchMedia(POINTER_FINE).matches;
const getIsMac = () => /Macintosh|Mac OS X/.test(navigator.userAgent);
const noSubscribe = () => () => undefined;
const onServer = () => false;

export function useShareEnvironment(): {isDesktop: boolean; isMac: boolean} {
    const isDesktop = useSyncExternalStore(subscribePointer, getIsDesktop, onServer);
    const isMac = useSyncExternalStore(noSubscribe, getIsMac, onServer);
    return {isDesktop, isMac};
}
