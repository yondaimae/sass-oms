// B4 Rule H — สิ่งที่ use case ของออเดอร์ log ได้: ไม่มีชื่อลูกค้า/หมายเหตุ (PII — หมายเหตุอาจมีเบอร์/ที่อยู่) · log แค่ id/จำนวน/วันที่
// ด่านที่สอง: redactForLog ปิด key customerName อีกชั้น (server/logger/logRedaction.ts)
interface LoggableOrderCommand {
    workSpaceId: string;
    id?: string;
    channel: string;
    orderedOn: string;
    dueOn: string;
    itemsAmount: number;
    shippingAmount: number;
    items: unknown[];
    packs: unknown[];
}

export const orderLogInput = (command: LoggableOrderCommand) => ({
    workSpaceId: command.workSpaceId,
    ...(command.id ? {id: command.id} : {}),
    channel: command.channel,
    orderedOn: command.orderedOn,
    dueOn: command.dueOn,
    itemsAmount: command.itemsAmount,
    shippingAmount: command.shippingAmount,
    itemCount: command.items.length,
    packCount: command.packs.length,
});
