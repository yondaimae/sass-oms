// คอมเมนต์ไม่ถูกแสดงบนหน้า (และอาจอธิบายกติกาคำต้องห้ามเอง) จึงตัดออกก่อนตรวจ — ใช้ร่วม receiptWording/legalWording spec
export const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
