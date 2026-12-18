// Thai QR Payment (EMVCo merchant-presented QR) — โครงสร้าง TLV: id 2 หลัก + ความยาว 2 หลัก + ค่า
// ต้องขึ้นต้นด้วย Payload Format Indicator (`000201`) และจบด้วย CRC (`6304` + CRC16-CCITT ของทุกตัวอักษรก่อนหน้ารวม `6304`)
// ใช้ตรวจ QR ของช่องทาง "โอนผ่านธนาคาร" ที่ถอดจากรูปใน browser — server ตรวจซ้ำเสมอ ดู docs/fix/billing/payment-method-qr-rules.md
export const MAX_THAI_QR_PAYLOAD_LENGTH = 512;

const crc16Ccitt = (input: string): string => {
    let crc = 0xffff;
    for (let i = 0; i < input.length; i++) {
        crc ^= input.charCodeAt(i) << 8;
        for (let bit = 0; bit < 8; bit++) {
            crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
};

const hasValidTlvStructure = (payload: string): boolean => {
    let index = 0;
    while (index < payload.length) {
        const header = payload.slice(index, index + 4);
        if (!/^\d{4}$/.test(header)) return false;
        index += 4 + Number(header.slice(2));
        if (index > payload.length) return false;
    }
    return true;
};

export function isThaiQrPayload(payload: string): boolean {
    if (payload.length > MAX_THAI_QR_PAYLOAD_LENGTH || !payload.startsWith('000201')) return false;
    if (!hasValidTlvStructure(payload)) return false;
    const crcIndex = payload.length - 8;
    if (crcIndex < 0 || payload.slice(crcIndex, crcIndex + 4) !== '6304') return false;
    return crc16Ccitt(payload.slice(0, crcIndex + 4)) === payload.slice(crcIndex + 4).toUpperCase();
}

// PromptPay credit transfer (tag 29) — AID นี้ = โอนเข้าพร้อมเพย์ (เบอร์/บัตร/e-Wallet/บัญชี) ใส่ยอดได้ตามมาตรฐาน
const PROMPTPAY_CREDIT_TRANSFER_AID = 'A000000677010111';

interface TlvField {
    id: string;
    value: string;
}

const parseTlv = (payload: string): TlvField[] => {
    const fields: TlvField[] = [];
    for (let index = 0; index + 4 <= payload.length;) {
        const length = Number(payload.slice(index + 2, index + 4));
        fields.push({id: payload.slice(index, index + 2), value: payload.slice(index + 4, index + 4 + length)});
        index += 4 + length;
    }
    return fields;
};

const encodeTlv = ({id, value}: TlvField) => `${id}${String(value.length).padStart(2, '0')}${value}`;

// QR "โอนผ่านธนาคาร" ที่เป็นพร้อมเพย์ (tag 29) → ใส่ยอดให้ขึ้นอัตโนมัติ: 01=12 (dynamic), tag 54 = ยอด, CRC ใหม่
// QR แบบอื่น (bill payment tag 30, QR ร้านค้า) หรือ payload ไม่ถูกต้อง หรือยอด ≤ 0 → null (ผู้เรียกแสดง QR เดิม)
// ดู docs/fix/billing/invoice-image-print-polish.md ข้อ 2
export function withPromptPayAmount(payload: string, amount: number): string | null {
    if (!(amount > 0) || !isThaiQrPayload(payload)) return null;
    const fields = parseTlv(payload).filter((field) => field.id !== '63' && field.id !== '54');
    const merchant = fields.find((field) => field.id === '29');
    if (!merchant || parseTlv(merchant.value).find((field) => field.id === '00')?.value !== PROMPTPAY_CREDIT_TRANSFER_AID) return null;

    const updated = fields.map((field) => (field.id === '01' ? {...field, value: '12'} : field));
    const amountField = {id: '54', value: amount.toFixed(2)};
    const insertAt = updated.findIndex((field) => Number(field.id) > 54);
    if (insertAt === -1) updated.push(amountField);
    else updated.splice(insertAt, 0, amountField);

    const body = `${updated.map(encodeTlv).join('')}6304`;
    return body + crc16Ccitt(body);
}
