// K9-2 bug — รูปแชร์ใบแจ้งหนี้: html-to-image คัดลอก computed style (รวม width/height เป็น px ที่วัดบนจอ) ลงทุก node
// และรูปไม่มี webfont (skipFonts) ตัวอักษรในรูปจึงกว้างกว่าบนจอ — ข้อความที่ browser ตัดบรรทัดเองจะตัดต่างจากจอแล้วล้นกรอบ
// จึงตัดบรรทัดด้วยโค้ดที่นี่ แล้วให้แต่ละบรรทัดเป็น no-wrap (ความสูงที่แช่ไว้ = 1 บรรทัดเสมอ) ดู docs/keen/K9-2-RESULT.md

// เผื่อตัวอักษรกว้างสุด (~12px ที่ 13px) ในกล่องกว้าง ~470px ของรูป 540px
export const IMAGE_LINE_MAX_CHARS = 32;

// 1 ตัว = ตัวอักษร + สระ/วรรณยุกต์ที่ซ้อนอยู่ (ห้ามแยกออกจากกัน)
const graphemes = (text: string): string[] => text.match(/\P{M}\p{M}*/gu) ?? [];

// ภาษาไทยไม่เว้นวรรคระหว่างคำ — ใช้ Intl.Segmenter หาขอบคำ (browser เก่าที่ไม่มี: ตัดที่ช่องว่าง แล้วตัดตามจำนวนตัวอักษร)
function words(text: string): string[] {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
        return Array.from(new Intl.Segmenter('th', {granularity: 'word'}).segment(text), (s) => s.segment);
    }
    return text.split(/(\s+)/).filter(Boolean);
}

export function imageTextLines(text: string, max = IMAGE_LINE_MAX_CHARS): string[] {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    if (graphemes(clean).length <= max) return [clean];

    const lines: string[] = [];
    let line: string[] = [];
    const flush = () => {
        const value = line.join('').trim();
        if (value) lines.push(value);
        line = [];
    };
    for (const word of words(clean)) {
        const chars = graphemes(word);
        if (line.length + chars.length <= max) {
            line.push(...chars);
            continue;
        }
        flush();
        if (/^\s+$/.test(word)) continue;
        for (let i = 0; i < chars.length; i += max) {
            line = chars.slice(i, i + max);
            if (i + max < chars.length) flush();
        }
    }
    flush();
    return lines;
}
