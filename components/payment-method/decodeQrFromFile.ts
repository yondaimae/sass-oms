import jsQR from "jsqr";

// ถอด QR จากรูปที่ผู้ใช้เลือกใน browser — คืน payload หรือ null ถ้าอ่านรูปไม่ได้/ไม่มี QR
// (server ตรวจว่าเป็น Thai QR ซ้ำอีกชั้นใน PaymentMethodSchema)
export async function decodeQrFromFile(file: File): Promise<string | null> {
    try {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d');
        if (!context) return null;
        context.drawImage(bitmap, 0, 0);
        bitmap.close();
        const {data, width, height} = context.getImageData(0, 0, canvas.width, canvas.height);
        return jsQR(data, width, height)?.data || null;
    } catch {
        return null;
    }
}
