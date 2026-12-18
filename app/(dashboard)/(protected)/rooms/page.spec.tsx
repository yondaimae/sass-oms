// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import RoomsPage from './page';
import {DashboardProfileProvider} from '@/components/dashboard/dashboard-profile-context';
import {roomListAction} from '@/server/rooms/infrastructure/actions/roomList.action';

vi.mock('@/server/rooms/infrastructure/actions/roomList.action', () => ({
    roomListAction: vi.fn(),
}));
vi.mock('@/server/rooms/infrastructure/actions/roomDelete.action', () => ({
    roomDeleteAction: vi.fn(),
}));
vi.mock('@/components/rooms/form', () => ({
    default: () => <div data-testid="room-form"/>,
}));
vi.mock('next/navigation', () => ({redirect: vi.fn()}));

import {redirect} from 'next/navigation';

const rooms = [
    {id: 'room-1', name: '101', baseRent: 3000, roomTypeId: 0, status: 'VACANT' as const},
];

function renderRoomsPage(permissions: string[]) {
    return render(
        <DashboardProfileProvider profile={null} workSpace={null} checklist={null} permissions={permissions}>
            <RoomsPage/>
        </DashboardProfileProvider>,
    );
}

describe('RoomsPage — route permission guard', () => {
    beforeEach(() => vi.clearAllMocks());

    it('redirects to /access-denied instead of rendering when the actor lacks view_room', () => {
        vi.mocked(roomListAction).mockResolvedValueOnce({data: rooms, total: rooms.length} as any);
        renderRoomsPage(['add_room']);

        expect(redirect).toHaveBeenCalledWith('/access-denied');
    });

    it('does not redirect when the actor has view_room', async () => {
        vi.mocked(roomListAction).mockResolvedValueOnce({data: rooms, total: rooms.length} as any);
        renderRoomsPage(['view_room']);

        await screen.findByText('ห้องพักทั้งหมด');
        expect(redirect).not.toHaveBeenCalled();
    });
});

describe('RoomsPage — permission-aware buttons', () => {
    it('shows "เพิ่มห้องใหม่" button when the actor has add_room', async () => {
        vi.mocked(roomListAction).mockResolvedValueOnce({data: rooms, total: rooms.length} as any);
        renderRoomsPage(['view_room', 'add_room']);

        expect(await screen.findByText('เพิ่มห้องใหม่')).toBeInTheDocument();
    });

    it('hides "เพิ่มห้องใหม่" button when the actor lacks add_room', async () => {
        vi.mocked(roomListAction).mockResolvedValueOnce({data: rooms, total: rooms.length} as any);
        renderRoomsPage(['view_room']);

        await screen.findByText('ห้องพักทั้งหมด'); // รอให้โหลดข้อมูลเสร็จก่อนเช็ค negative assertion
        expect(screen.queryByText('เพิ่มห้องใหม่')).not.toBeInTheDocument();
    });

    it('hides the "จัดการ" dropdown entirely when the actor has neither change_room nor delete_room', async () => {
        vi.mocked(roomListAction).mockResolvedValueOnce({data: rooms, total: rooms.length} as any);
        renderRoomsPage(['view_room']);

        await screen.findByText('ห้องพักทั้งหมด');
        expect(screen.queryByText('เปิดเมนู')).not.toBeInTheDocument();
    });

    it('hides the "การจัดการ" column header entirely when the actor has neither change_room nor delete_room', async () => {
        vi.mocked(roomListAction).mockResolvedValueOnce({data: rooms, total: rooms.length} as any);
        renderRoomsPage(['view_room']);

        await screen.findByText('ห้องพักทั้งหมด');
        expect(screen.queryByText('การจัดการ')).not.toBeInTheDocument();
    });

    it('shows the "การจัดการ" column header when the actor has change_room', async () => {
        vi.mocked(roomListAction).mockResolvedValueOnce({data: rooms, total: rooms.length} as any);
        renderRoomsPage(['view_room', 'change_room']);

        expect(await screen.findByText('การจัดการ')).toBeInTheDocument();
    });

    it('shows the "จัดการ" dropdown when the actor has change_room', async () => {
        vi.mocked(roomListAction).mockResolvedValueOnce({data: rooms, total: rooms.length} as any);
        renderRoomsPage(['view_room', 'change_room']);

        expect((await screen.findAllByText('เปิดเมนู')).length).toBeGreaterThan(0);
    });
});

describe('RoomsPage — rent currency', () => {
    // ห้ามมีสัญลักษณ์เปโซทั้ง repo — architecture/currencySymbol.spec.ts
    it('shows monthly rent in Thai baht (฿)', async () => {
        vi.mocked(roomListAction).mockResolvedValueOnce({data: rooms, total: rooms.length} as any);
        renderRoomsPage(['view_room']);

        await screen.findByText('ห้องพักทั้งหมด');
        expect((await screen.findAllByText(/฿3,000/)).length).toBeGreaterThan(0);
    });
});
