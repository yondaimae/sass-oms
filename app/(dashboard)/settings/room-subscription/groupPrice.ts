// ราคาหัวการ์ดกลุ่ม — ห้องในกลุ่มราคาต่างกันได้เมื่อแก้ราคาจากบิล (เฉพาะห้องนั้น) จึงแสดงช่วงราคาแทนราคาของสมาชิกแถวแรก
// ดู docs/fix/billing/edit-invoice-subscription-mechanic.md
export const formatGroupPrice = (members: { amount: number }[]): string => {
    const amounts = members.map((member) => member.amount);
    const min = Math.min(...amounts);
    const max = Math.max(...amounts);
    return min === max ? `฿${min.toLocaleString()}` : `฿${min.toLocaleString()}–${max.toLocaleString()}`;
};
