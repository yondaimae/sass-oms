import {PaymentMethodProps} from "@/server/billing/domain/entities/paymentMethod.entity";
import {stripPromptPaySeparators} from "@/server/share/libs/promptPay";

// เก็บเฉพาะฟิลด์ของประเภทที่เลือก — กันข้อมูลประเภทเดิมค้างเมื่อเปลี่ยนประเภท และไม่เขียนรูป QR (qrImage*) อีก
// (QR มาจาก promptPayId / qrPayload เท่านั้น) ดู docs/fix/billing/payment-method-qr-rules.md
export function toChannelProps(props: PaymentMethodProps): PaymentMethodProps {
    const noQrImage = {qrImageUrl: null, qrImagePath: null, qrImageBucket: null};
    if (props.type === 'PROMPTPAY_QR') {
        return {
            ...props,
            ...noQrImage,
            promptPayId: props.promptPayId ? stripPromptPaySeparators(props.promptPayId) : null,
            qrPayload: null,
            bankName: null,
            accountName: null,
            accountNumber: null,
        };
    }
    return {...props, ...noQrImage, promptPayId: null};
}
