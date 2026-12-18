// @vitest-environment jsdom
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {toBlob} from 'html-to-image';
import {buildInvoiceShareImage, copyImageToClipboard, downloadImageFile, InvoiceShareSource, startFileShare} from './invoiceShareImage';
import {IResponseInvoiceDetail} from '@/server/billing/applications/dto/billingCycle.dto';

// แชร์บิลบนมือถือ — docs/fix/billing/share-invoice-image-mobile.md
vi.mock('html-to-image', () => ({toBlob: vi.fn()}));
vi.mock('qrcode.react', () => ({QRCodeSVG: () => <svg data-testid="qr-svg"/>}));

const invoice: IResponseInvoiceDetail = {
    id: 'inv-1', roomId: 'room-1', roomName: 'A101', baseRent: 3000, grandTotal: 3000, status: 'PUBLISHED',
    meter: [], invoiceItems: [{id: 'item-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true}],
    slip: null,
};
const source = (logoUrl: string | null = null): InvoiceShareSource => ({
    invoice,
    cyclePeriod: {
        id: 'cycle-1', status: 'PUBLISHED', totalAmount: 3000, startDate: new Date('2026-01-01'),
        endDate: new Date('2026-02-01'), dueDate: new Date('2026-02-10'), cycleMonth: 1, cycleYear: 2026, invoice: [invoice],
    },
    workSpace: {name: 'หอทดสอบ', logoUrl},
    paymentMethods: [],
    roomNumber: 'A101',
});
const png = () => new Blob([new Uint8Array([137, 80, 78, 71])], {type: 'image/png'});

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

describe('buildInvoiceShareImage', () => {
    beforeEach(() => {
        vi.mocked(toBlob).mockReset().mockResolvedValue(png());
    });
    afterEach(() => vi.unstubAllGlobals());

    it('returns a PNG File named after the room, plus a data URL for the save-image view', async () => {
        const image = await buildInvoiceShareImage(source());
        expect(image.file).toBeInstanceOf(File);
        expect(image.file.type).toBe('image/png');
        expect(image.file.name).toBe('invoice-A101.png');
        expect(image.dataUrl).toMatch(/^data:image\/png;base64,/);
    });

    it('does not ask html-to-image to refetch images (no cacheBust)', async () => {
        await buildInvoiceShareImage(source());
        expect(vi.mocked(toBlob).mock.calls[0][1]).not.toHaveProperty('cacheBust', true);
    });

    it('removes the off-screen container after building, also when toBlob returns null', async () => {
        const before = document.body.childElementCount;
        await buildInvoiceShareImage(source());
        expect(document.body.childElementCount).toBe(before);

        vi.mocked(toBlob).mockResolvedValueOnce(null);
        await expect(buildInvoiceShareImage(source())).rejects.toThrow();
        expect(document.body.childElementCount).toBe(before);
    });

    it('fetches the logo once per page load and draws it from a data URL', async () => {
        // ไม่ใช้ new Response(png()) — Response ของ Node 22 (CI) รับ Blob ของ jsdom เป็น body ไม่ได้ (object.stream is not a function)
        const fetchMock = vi.fn().mockResolvedValue({ok: true, blob: async () => png()});
        vi.stubGlobal('fetch', fetchMock);
        let logoSrc: string | null | undefined;
        vi.mocked(toBlob).mockImplementation(async (node) => {
            logoSrc = (node as HTMLElement).querySelector('img')?.getAttribute('src');
            return png();
        });

        await buildInvoiceShareImage(source('https://storage.test/logo-once.png?token=a'));
        await buildInvoiceShareImage(source('https://storage.test/logo-once.png?token=a'));

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(logoSrc).toMatch(/^data:/);
    });

    it('still builds the image, without a logo, when the logo cannot be fetched', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
        let hasImg = true;
        vi.mocked(toBlob).mockImplementation(async (node) => {
            hasImg = !!(node as HTMLElement).querySelector('img');
            return png();
        });

        const image = await buildInvoiceShareImage(source('https://storage.test/logo-broken.png'));
        expect(image.file.name).toBe('invoice-A101.png');
        expect(hasImg).toBe(false);
    });
});

describe('startFileShare', () => {
    const file = new File([png()], 'invoice-A101.png', {type: 'image/png'});
    const stubShare = (canShare: ((d: ShareData) => boolean) | undefined, share = vi.fn().mockResolvedValue(undefined)) => {
        Object.defineProperty(navigator, 'canShare', {configurable: true, value: canShare});
        Object.defineProperty(navigator, 'share', {configurable: true, value: share});
        return share;
    };
    afterEach(() => {
        Reflect.deleteProperty(navigator, 'canShare');
        Reflect.deleteProperty(navigator, 'share');
    });

    it('Rule C: shares only the image file, with no text or title alongside it', () => {
        const share = stubShare(() => true);
        expect(startFileShare(file, vi.fn())).toBe(true);
        expect(share).toHaveBeenCalledWith({files: [file]});
    });

    it('Rule D: never shares anything when the browser cannot share files', () => {
        const share = stubShare(() => false);
        expect(startFileShare(file, vi.fn())).toBe(false);
        expect(share).not.toHaveBeenCalled();
    });

    it('Rule D: treats a browser without canShare as unable to share files', () => {
        const share = stubShare(undefined);
        expect(startFileShare(file, vi.fn())).toBe(false);
        expect(share).not.toHaveBeenCalled();
    });

    it('Rule E: reports a refused share so the save-image view can open', async () => {
        stubShare(() => true, vi.fn().mockRejectedValue(new DOMException('no activation', 'NotAllowedError')));
        const onRefused = vi.fn();
        startFileShare(file, onRefused);
        await vi.waitFor(() => expect(onRefused).toHaveBeenCalled());
    });

    it('Rule E: does nothing when the user cancels the share sheet', async () => {
        const share = stubShare(() => true, vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError')));
        const onRefused = vi.fn();
        startFileShare(file, onRefused);
        await share.mock.results[0].value.catch(() => undefined);
        await Promise.resolve();
        expect(onRefused).not.toHaveBeenCalled();
    });
});

// แชร์บน PC — docs/fix/billing/share-invoice-image-mobile.md (ส่วนเพิ่ม)
describe('copyImageToClipboard', () => {
    const file = new File([png()], 'invoice-A101.png', {type: 'image/png'});
    class FakeClipboardItem {
        constructor(readonly items: Record<string, Blob>) {}
    }
    afterEach(() => {
        vi.unstubAllGlobals();
        Reflect.deleteProperty(navigator, 'clipboard');
    });

    it('Rule I: writes the prepared PNG to the clipboard synchronously, inside the click', async () => {
        const write = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal('ClipboardItem', FakeClipboardItem);
        Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {write}});

        const copying = copyImageToClipboard(file);
        // ต้องเรียก write() แล้วก่อน await ใดๆ — Safari บน Mac ปฏิเสธการเขียน clipboard ที่หลุดจาก user gesture
        expect(write).toHaveBeenCalledTimes(1);
        const [items] = write.mock.calls[0] as [FakeClipboardItem[]];
        expect(items[0].items).toEqual({'image/png': file});
        await expect(copying).resolves.toBeUndefined();
    });

    it('Rule K: treats a browser without ClipboardItem as unable to copy', async () => {
        vi.stubGlobal('ClipboardItem', undefined);
        Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {write: vi.fn()}});
        await expect(copyImageToClipboard(file)).rejects.toThrow();
    });

    it('Rule K: rejects when the browser refuses the clipboard write', async () => {
        vi.stubGlobal('ClipboardItem', FakeClipboardItem);
        Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {write: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError'))}});
        await expect(copyImageToClipboard(file)).rejects.toBeDefined();
    });
});

describe('downloadImageFile', () => {
    afterEach(() => vi.restoreAllMocks());

    it('Rule L: downloads the prepared image as invoice-<room>.png', () => {
        const file = new File([png()], 'invoice-A101.png', {type: 'image/png'});
        URL.createObjectURL = vi.fn(() => 'blob:invoice');
        URL.revokeObjectURL = vi.fn();
        const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

        downloadImageFile(file);

        expect(URL.createObjectURL).toHaveBeenCalledWith(file);
        expect((anchorClick.mock.contexts[0] as HTMLAnchorElement).download).toBe('invoice-A101.png');
        expect((anchorClick.mock.contexts[0] as HTMLAnchorElement).href).toBe('blob:invoice');
    });
});

// K9-2 — รูปแชร์ของหอที่ไม่มีช่องทางชำระเงิน: กล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" (docs/keen/k9-onboarding-skip-payment-plan.md)
describe('buildInvoiceShareImage — K9-2 wiring', () => {
    it('renders the pay-the-owner box with the dorm phone into the shared image when there is no payment method', async () => {
        let captured = '';
        vi.mocked(toBlob).mockReset().mockImplementation(async (node: HTMLElement) => {
            captured = node.querySelector('[data-testid="tenant-pay-owner-box"]')?.textContent ?? '';
            return png();
        });

        await buildInvoiceShareImage({...source(), workSpace: {name: 'หอทดสอบ', logoUrl: null, mobile: '081-000-0000'}});

        expect(captured).toContain('ชำระเงินกับผู้ดูแลหอโดยตรง');
        expect(captured).toContain('หอทดสอบ');
        expect(captured).toContain('โทร 081-000-0000');
    });

    // K9-2 bug — DOM ที่ส่งให้ html-to-image: บรรทัดในกล่องต้องไม่ให้ browser ตัดเอง
    it('hands html-to-image a box whose lines are all no-wrap (dorm "Test Skip", no phone)', async () => {
        let classes: string[] = [];
        let names: string[] = [];
        vi.mocked(toBlob).mockReset().mockImplementation(async (node: HTMLElement) => {
            const box = node.querySelector('[data-testid="tenant-pay-owner-box"]');
            classes = Array.from(box?.querySelectorAll('p') ?? []).map((p) => p.className);
            names = Array.from(box?.querySelectorAll('[data-testid="tenant-pay-owner-name-line"]') ?? []).map((p) => p.textContent ?? '');
            return png();
        });

        await buildInvoiceShareImage({...source(), workSpace: {name: 'Test Skip', logoUrl: null}});

        expect(names).toEqual(['Test Skip']);
        expect(classes.length).toBe(2);
        for (const c of classes) expect(c).toContain('whitespace-nowrap');
    });
});
