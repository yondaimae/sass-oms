// ตรวจว่า server action ของ billing เอา workSpaceId มาจาก getAuthorizedActionContext() เท่านั้น — หลัง phase 5a ไม่มี FK/connect
// ไป WorkSpaces คอยเช็คให้แล้ว ดู docs/fix/architecture/phase5a-billing-workspace-boundary.md
const RULES: [RegExp, string][] = [
    [/\bcommand\.workSpaceId\b/, 'reads command.workSpaceId'],
    [/\bcommand\.filter\.workSpaceId\b/, 'reads command.filter.workSpaceId'],
    // {workSpaceId, ...x} หรือ {workSpaceId: y, ...x} — spread ทีหลังทับค่าจาก context ได้
    [/[{,]\s*workSpaceId(\s*:\s*[^,{}]+)?\s*,\s*\.\.\./, 'puts workSpaceId before a spread'],
];

export function findClientWorkspaceSources(file: string, content: string): string[] {
    const violations: string[] = [];
    if (!content.includes('getAuthorizedActionContext(')) {
        violations.push(`${file}: does not call getAuthorizedActionContext`);
    }
    for (const [pattern, message] of RULES) {
        if (pattern.test(content)) violations.push(`${file}: ${message}`);
    }
    return violations;
}
