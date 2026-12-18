// @vitest-environment jsdom
import {describe, it, expect, vi} from 'vitest';
import {render, screen, fireEvent} from '@testing-library/react';
import '@testing-library/jest-dom';
import {StaleDraftBanner} from './StaleDraftBanner';

// Rule E/H — docs/fix/billing/rate-change-flow.md
describe('StaleDraftBanner', () => {
    it('Rule E: tells the owner the draft uses old data and how many rooms', () => {
        render(<StaleDraftBanner staleCount={2} isRecreating={false} onRecreate={vi.fn()}/>);
        expect(screen.getByText(/บิลร่างนี้ใช้ข้อมูลเก่า/)).toBeInTheDocument();
        expect(screen.getByText(/2 ห้อง/)).toBeInTheDocument();
    });

    it('Rule H: offers "สร้างบิลร่างใหม่"', () => {
        const onRecreate = vi.fn();
        render(<StaleDraftBanner staleCount={1} isRecreating={false} onRecreate={onRecreate}/>);
        fireEvent.click(screen.getByRole('button', {name: 'สร้างบิลร่างใหม่'}));
        expect(onRecreate).toHaveBeenCalledOnce();
    });

    it('shows nothing when no draft is stale', () => {
        const {container} = render(<StaleDraftBanner staleCount={0} isRecreating={false} onRecreate={vi.fn()}/>);
        expect(container).toBeEmptyDOMElement();
    });
});
