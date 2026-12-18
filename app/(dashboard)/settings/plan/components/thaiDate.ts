// วันที่บนใบสั่งซื้อ/ใบเสร็จรับเงิน — ปฏิทินพุทธ (th-TH) เวลาไทยตายตัว: server ใน Docker เป็น UTC ห้ามพึ่ง timezone ของเครื่อง
// docs/feature/tenant/plan-purchase-receipt.md
export const formatThaiDate = (date: Date | string): string =>
    new Date(date).toLocaleDateString('th-TH', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok'});

export const formatThaiDateTime = (date: Date | string): string =>
    new Date(date).toLocaleString('th-TH', {
        day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok',
    });
