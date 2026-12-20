// @vitest-environment jsdom
import {describe, it, expect} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import AccessDeniedPage from './page';

// B1 Rule D — ปุ่มกลับเดิมไป "/" ซึ่งพา OPERATOR ของร้านที่ข้อมูลยังไม่ครบวนกลับมาที่นี่ — /settings/profile เปิดได้ทุก role
describe('AccessDeniedPage', () => {
    it('Rule D (B1): ปุ่มกลับในหน้า access-denied ไปหน้าโปรไฟล์', () => {
        render(<AccessDeniedPage/>);
        const links = screen.getAllByRole('link');
        expect(links).toHaveLength(1);
        expect(links[0]).toHaveAttribute('href', '/settings/profile');
    });

    it('Rule E (B1): พูดถึงเจ้าของร้านและแสดงชื่อแอป Bakery', () => {
        render(<AccessDeniedPage/>);
        expect(document.body.textContent).toMatch(/เจ้าของร้าน/);
        expect(document.body.textContent).toMatch(/Bakery/);
        expect(document.body.textContent).not.toMatch(/หอ|Dorm/);
    });
});
