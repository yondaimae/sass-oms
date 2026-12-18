// เลขพร้อมเพย์ = เบอร์มือถือ 10 หลัก หรือเลขผู้เสียภาษี 13 หลัก — ใช้ทั้งช่องทางรับเงินของแพลตฟอร์ม (platformAdmin)
// และช่องทางชำระเงินของ workspace (billing) ดู docs/fix/billing/payment-method-qr-rules.md
export const stripPromptPaySeparators = (value: string) => value.replace(/[\s-]/g, '');

const PROMPT_PAY_PATTERN = /^(\d{10}|\d{13})$/;

export const isValidPromptPayId = (value: string) => PROMPT_PAY_PATTERN.test(stripPromptPaySeparators(value));
