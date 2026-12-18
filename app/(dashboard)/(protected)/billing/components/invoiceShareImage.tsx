import {IResponseBillingCyclePeriod, IResponseInvoiceDetail} from "@/server/billing/applications/dto/billingCycle.dto";
import {IResponsePaymentMethod} from "@/server/billing/applications/dto/paymentMethod.dto";
import {TenantInvoice, TenantInvoiceWorkSpace} from "./TenantInvoice";
import {buildTenantInvoice} from "./tenantInvoiceView";

// รูปใบแจ้งหนี้สำหรับแชร์บนมือถือ — สร้างล่วงหน้าตอนเปิด dialog แล้วกดแชร์เรียก share() ทันทีในจังหวะกด
// (user activation) ดู docs/fix/billing/share-invoice-image-mobile.md
export interface InvoiceShareSource {
    invoice: IResponseInvoiceDetail;
    cyclePeriod: IResponseBillingCyclePeriod;
    workSpace: TenantInvoiceWorkSpace;
    paymentMethods: IResponsePaymentMethod[];
    roomNumber: string;
}

export interface InvoiceShareImage {
    file: File;
    // แสดงในมุมมอง "กดค้างเพื่อบันทึกรูป" — data URL ไม่ใช่ blob: URL เพราะ in-app browser บางตัวบันทึกรูป blob: ไม่ได้
    dataUrl: string;
}

const blobToDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
});

// โลโก้ fetch ครั้งเดียวต่อการโหลดหน้า แล้วฝังเป็น data URL — html-to-image จึงไม่ต้อง fetch ซ้ำทุกครั้งที่สร้างรูป
// (เดิมใช้ cacheBust ซึ่งยิง request ใหม่ทุกครั้ง) และไม่เจอปัญหา CORS cache ของ <img> ที่โหลดโลโก้เดียวกันไว้แล้ว
// fetch ไม่สำเร็จ → null (รูปออกได้โดยไม่มีโลโก้ ดีกว่าแชร์ไม่ได้เลย)
const logoCache = new Map<string, Promise<string | null>>();

function loadLogoDataUrl(url: string): Promise<string | null> {
    let cached = logoCache.get(url);
    if (!cached) {
        cached = fetch(url, {mode: 'cors'})
            .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(`logo ${res.status}`))))
            .then(blobToDataUrl)
            .catch(() => null);
        logoCache.set(url, cached);
    }
    return cached;
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

export async function buildInvoiceShareImage(source: InvoiceShareSource): Promise<InvoiceShareImage> {
    const [{toBlob}, {createRoot}, logoUrl] = await Promise.all([
        import('html-to-image'),
        import('react-dom/client'),
        source.workSpace.logoUrl ? loadLogoDataUrl(source.workSpace.logoUrl) : Promise.resolve(null),
    ]);

    const container = document.createElement('div');
    Object.assign(container.style, {position: 'fixed', top: '0', left: '-9999px', background: '#ffffff'});
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
        root.render(
            <TenantInvoice
                view={buildTenantInvoice(source.invoice, source.cyclePeriod)}
                workSpace={{...source.workSpace, logoUrl}}
                paymentMethods={source.paymentMethods}
                variant="image"
            />,
        );
        await nextFrame();
        await nextFrame();
        const target = container.firstElementChild as HTMLElement;
        const blob = await toBlob(target, {quality: 0.95, pixelRatio: 2, skipFonts: true});
        if (!blob) throw new Error('ไม่สามารถสร้างรูปภาพใบแจ้งหนี้ได้');
        const file = new File([blob], `invoice-${source.roomNumber}.png`, {type: 'image/png'});
        return {file, dataUrl: await blobToDataUrl(blob)};
    } finally {
        root.unmount();
        container.remove();
    }
}

// เรียกตรงจาก click handler โดยไม่มี await คั่น — คืน false เมื่อ browser แชร์ไฟล์ไม่ได้ (ผู้เรียกแสดงรูปให้กดค้างบันทึก)
// แชร์ไฟล์อย่างเดียว ไม่ส่ง text/title — แอปปลายทางบางตัวบน Android หยิบแค่ข้อความแล้วทิ้งรูป
// ไม่มี fallback เป็นข้อความ และไม่สั่งดาวน์โหลดไฟล์ตรง (in-app browser อย่าง LINE จัดการดาวน์โหลดไม่ได้)
export function startFileShare(file: File, onRefused: () => void): boolean {
    if (typeof navigator.canShare !== 'function' || !navigator.canShare({files: [file]})) return false;
    navigator.share({files: [file]}).catch((err: unknown) => {
        // ผู้ใช้ปิด share sheet เอง — เช็คจาก name เพราะ DOMException ไม่ได้เป็น instanceof Error ในทุก engine
        if ((err as {name?: string} | null)?.name === 'AbortError') return;
        onRefused();
    });
    return true;
}

// PC: คัดลอกรูปไปวางในแชท LINE PC — เรียก clipboard.write ทันทีใน click ด้วยรูปที่เตรียมไว้ (Safari บน Mac ปฏิเสธการเขียน
// clipboard ที่หลุดจาก user gesture) ไม่รองรับรูปใน clipboard → reject ให้ผู้เรียกแสดงข้อความ + ปุ่มดาวน์โหลด
export function copyImageToClipboard(file: Blob): Promise<void> {
    if (typeof ClipboardItem === 'undefined' || typeof navigator.clipboard?.write !== 'function') {
        return Promise.reject(new Error('clipboard image unsupported'));
    }
    try {
        return navigator.clipboard.write([new ClipboardItem({'image/png': file})]);
    } catch (err) {
        return Promise.reject(err);
    }
}

// PC: ดาวน์โหลดตรงได้ (ข้อห้ามดาวน์โหลดเป็นของ in-app browser บนมือถือ — มือถือไม่เรียกฟังก์ชันนี้)
export function downloadImageFile(file: File): void {
    const objectUrl = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
