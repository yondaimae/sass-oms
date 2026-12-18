import {useEffect, useState} from "react";
import {buildInvoiceShareImage, InvoiceShareImage, InvoiceShareSource} from "./invoiceShareImage";

export type InvoiceShareImageStatus = 'idle' | 'preparing' | 'ready' | 'error';

interface State {
    source: InvoiceShareSource | null;
    attempt: number;
    status: InvoiceShareImageStatus;
    image?: InvoiceShareImage;
}

// เตรียมรูปแชร์ทันทีที่ได้ source (ตอนเปิด dialog ของบิลที่แชร์ได้) — ผลของ source เก่า (สลับห้อง/ปิด dialog) ถูกทิ้ง
// ส่ง source ที่ memo ไว้ — object ใหม่ทุก render จะสร้างรูปใหม่ทุก render ดู docs/fix/billing/share-invoice-image-mobile.md
export function useInvoiceShareImage(source: InvoiceShareSource | null) {
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState<State>({source: null, attempt: 0, status: 'idle'});

    useEffect(() => {
        if (!source) return;
        let cancelled = false;
        buildInvoiceShareImage(source).then(
            (image) => { if (!cancelled) setState({source, attempt, status: 'ready', image}); },
            () => { if (!cancelled) setState({source, attempt, status: 'error'}); },
        );
        return () => { cancelled = true; };
    }, [source, attempt]);

    const retry = () => setAttempt((n) => n + 1);
    if (!source) return {status: 'idle' as const, image: undefined, retry};
    // ผลที่เก็บไว้เป็นของ source/รอบอื่น → ยังเตรียมอยู่
    if (state.source !== source || state.attempt !== attempt) return {status: 'preparing' as const, image: undefined, retry};
    return {status: state.status, image: state.image, retry};
}
