// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach, beforeAll} from 'vitest';
import {render, screen, fireEvent, waitFor, within} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import RoomBatchCreateForm from './RoomBatchCreateForm';
import {roomBatchCreateAction} from '@/server/rooms/infrastructure/actions/roomBatchCreate.action';

// ฟอร์มนี้ render ข้อความ validation error ผ่าน t(...) (i18next) — ถ้าไม่ init ก่อน t() จะคืน undefined
// ทำให้ query หา Thai text ไม่เจอ (pattern เดียวกับ components/settings/onboarding-shell.spec.tsx)
beforeAll(async () => {
    if (!i18next.isInitialized) {
        await i18next.init(getOptions());
    }
});

vi.mock('@/server/rooms/infrastructure/actions/roomBatchCreate.action', () => ({
    roomBatchCreateAction: vi.fn(),
}));

// AccordionTrigger/Checkbox บนฟอร์มนี้อยู่ใต้ <form> จริง (ต้องมี <form> ครอบเพื่อให้ react-hook-form's
// handleSubmit ทำงาน) ทำให้ Radix Checkbox เห็นว่าตัวเองเป็น form control แล้ว mount BubbleInput ที่ใช้
// useSize -> ResizeObserver ภายใน — jsdom ไม่มี ResizeObserver ให้ mock เอง (ตาม pattern เดียวกับ
// components/billing-config/form.spec.tsx, components/dashboard/top-bar.spec.tsx)
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
global.ResizeObserver = ResizeObserverMock;

// ---- helpers: เดินผ่าน step ด้วยปุ่ม "ถัดไป: <ชื่อ step>" เหมือน user จริง ----
const next = (label: string) => fireEvent.click(screen.getByRole('button', {name: `ถัดไป: ${label}`}));
const back = () => fireEvent.click(screen.getByRole('button', {name: 'ย้อนกลับ'}));
const goToStatus = () => next('ตั้งสถานะ');
const goToPrice = () => {
    goToStatus();
    next('ตั้งราคา');
};
const fillRate = (value = '3500') => fireEvent.change(screen.getByLabelText('เรทราคา 1'), {target: {value}});
const selectAllInTier = () => fireEvent.click(screen.getAllByRole('button', {name: 'เลือกทั้งหมด'})[0]);
const goToSummary = () => {
    goToPrice();
    fillRate();
    selectAllInTier();
    next('สรุป');
};
const save = () => fireEvent.click(screen.getByRole('button', {name: 'สร้างห้องพัก'}));
const stepper = () => within(screen.getByRole('navigation', {name: 'ขั้นตอนการสร้างห้องพัก'}));

const roomNames = (count: number, prefix = 'A1') =>
    Array.from({length: count}, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}`);

describe('RoomBatchCreateForm', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('step 1 — สร้างห้อง', () => {
        it('shows a preview example room number for the default single building/floor', () => {
            render(<RoomBatchCreateForm/>);
            expect(screen.getAllByText(/A101/).length).toBeGreaterThan(0);
        });

        it('updates the preview when the room count for a floor changes', () => {
            render(<RoomBatchCreateForm/>);
            const roomCountInput = screen.getByLabelText('จำนวนห้อง ชั้นที่ 1');
            fireEvent.change(roomCountInput, {target: {value: '2'}});
            expect(screen.getByText('A101, A102')).toBeInTheDocument();
        });

        it('falls back to 1 room instead of NaN when the room-count field is cleared mid-typing', () => {
            render(<RoomBatchCreateForm/>);
            const roomCountInput = screen.getByLabelText('จำนวนห้อง ชั้นที่ 1');

            fireEvent.change(roomCountInput, {target: {value: ''}});

            expect(roomCountInput).toHaveValue(1);
            expect(screen.getAllByText('A101').length).toBeGreaterThan(0);
            expect(screen.queryByText('A102')).not.toBeInTheDocument();
        });

        it('starts on step 1 with no back button, and only the price/status/summary steps ahead', () => {
            render(<RoomBatchCreateForm/>);
            expect(screen.getByLabelText('จำนวนอาคาร')).toBeInTheDocument();
            expect(screen.queryByRole('button', {name: 'ย้อนกลับ'})).not.toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'ถัดไป: ตั้งสถานะ'})).toBeEnabled();
            expect(screen.queryByLabelText('เรทราคา 1')).not.toBeInTheDocument();
        });

        it('Rule D: does not advance from step 1 when the generated room names collide, and says why', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.click(screen.getByRole('checkbox', {name: 'ชื่ออาคาร'}));
            fireEvent.click(screen.getByRole('checkbox', {name: 'เลขชั้น'}));
            fireEvent.change(screen.getByLabelText('จำนวนชั้น'), {target: {value: '2'}});

            expect(screen.getByRole('button', {name: 'ถัดไป: ตั้งสถานะ'})).toBeDisabled();
            expect(screen.getByText(/ชื่อห้องซ้ำกัน/)).toBeInTheDocument();
        });

        it('updates the preview example numbers when a building name is renamed', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('จำนวนห้อง ชั้นที่ 1'), {target: {value: '2'}});

            fireEvent.change(screen.getByRole('textbox', {name: 'ชื่ออาคาร'}), {target: {value: 'X'}});

            expect(screen.getByText('X101, X102')).toBeInTheDocument();
        });

        it('Rule D: does not advance from step 1 when a building name is left blank', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByRole('textbox', {name: 'ชื่ออาคาร'}), {target: {value: ''}});

            expect(screen.getByRole('button', {name: 'ถัดไป: ตั้งสถานะ'})).toBeDisabled();
            expect(screen.getByText('กรุณากรอกชื่ออาคารให้ครบ')).toBeInTheDocument();
        });
    });

    describe('step 2 — ตั้งสถานะ', () => {
        it('all rooms start vacant by default', () => {
            render(<RoomBatchCreateForm/>);
            goToStatus();
            expect(screen.getByText('ว่าง (10 ห้อง)')).toBeInTheDocument();
            expect(screen.getByText('มีผู้เช่าแล้ว (0 ห้อง)')).toBeInTheDocument();
        });

        it('clicking a room chip toggles it between vacant and occupied', () => {
            render(<RoomBatchCreateForm/>);
            goToStatus();

            fireEvent.click(screen.getByRole('button', {name: 'ห้อง A101'}));
            expect(screen.getByText('ว่าง (9 ห้อง)')).toBeInTheDocument();
            expect(screen.getByText('มีผู้เช่าแล้ว (1 ห้อง)')).toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'ห้อง A101'})).toHaveAttribute('aria-pressed', 'true');

            fireEvent.click(screen.getByRole('button', {name: 'ห้อง A101'}));
            expect(screen.getByText('ว่าง (10 ห้อง)')).toBeInTheDocument();
            expect(screen.getByText('มีผู้เช่าแล้ว (0 ห้อง)')).toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'ห้อง A101'})).toHaveAttribute('aria-pressed', 'false');
        });

        it('clicking "เลือกทั้งหมด" marks every generated room as occupied', () => {
            render(<RoomBatchCreateForm/>);
            goToStatus();

            fireEvent.click(screen.getByRole('button', {name: 'เลือกทั้งหมด สถานะมีผู้เช่าแล้ว'}));

            expect(screen.getByText('ว่าง (0 ห้อง)')).toBeInTheDocument();
            expect(screen.getByText('มีผู้เช่าแล้ว (10 ห้อง)')).toBeInTheDocument();
        });

        it('clicking "ล้างที่เลือก" moves every room back to vacant', () => {
            render(<RoomBatchCreateForm/>);
            goToStatus();
            fireEvent.click(screen.getByRole('button', {name: 'เลือกทั้งหมด สถานะมีผู้เช่าแล้ว'}));

            fireEvent.click(screen.getByRole('button', {name: 'ล้างที่เลือก สถานะมีผู้เช่าแล้ว'}));

            expect(screen.getByText('ว่าง (10 ห้อง)')).toBeInTheDocument();
            expect(screen.getByText('มีผู้เช่าแล้ว (0 ห้อง)')).toBeInTheDocument();
        });

        it('Rule I: renders each floor of each building as its own labelled row', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('จำนวนอาคาร'), {target: {value: '2'}});
            fireEvent.change(screen.getAllByLabelText('จำนวนชั้น')[0], {target: {value: '2'}});
            goToStatus();

            const rows = screen.getAllByRole('group', {name: /^อาคาร [AB] ชั้น \d+$/});
            expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['อาคาร A ชั้น 1', 'อาคาร A ชั้น 2', 'อาคาร B ชั้น 1']);

            const floor1 = screen.getByRole('group', {name: 'อาคาร A ชั้น 1'});
            expect(within(floor1).getByRole('button', {name: 'ห้อง A101'})).toBeInTheDocument();
            expect(within(floor1).queryByRole('button', {name: 'ห้อง A201'})).not.toBeInTheDocument();
            expect(within(floor1).queryByRole('button', {name: 'ห้อง B101'})).not.toBeInTheDocument();
        });

        it('has a back button that returns to step 1 with the entered values kept', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('จำนวนห้อง ชั้นที่ 1'), {target: {value: '3'}});
            goToStatus();

            back();

            expect(screen.getByLabelText('จำนวนห้อง ชั้นที่ 1')).toHaveValue(3);
        });
    });

    describe('step 3 — ตั้งราคา', () => {
        it('adds another price tier row when the + button is clicked', () => {
            render(<RoomBatchCreateForm/>);
            goToPrice();
            fireEvent.click(screen.getByRole('button', {name: 'เพิ่มเรทราคา'}));
            expect(screen.getAllByLabelText(/^เรทราคา \d+$/)).toHaveLength(2);
        });

        it('clicking a room chip toggles it in and out of the current price tier', () => {
            render(<RoomBatchCreateForm/>);
            goToPrice();
            const chip = screen.getByRole('button', {name: 'A101'});

            fireEvent.click(chip);
            expect(screen.getByText('เลขห้อง (1 ห้อง)')).toBeInTheDocument();

            fireEvent.click(chip);
            expect(screen.getByText('เลขห้อง (0 ห้อง)')).toBeInTheDocument();
        });

        it('clicking a room chip already assigned to another tier moves it there instead of duplicating it', () => {
            render(<RoomBatchCreateForm/>);
            goToPrice();
            fireEvent.click(screen.getByRole('button', {name: 'เพิ่มเรทราคา'}));
            const [tier1Label, tier2Label] = screen.getAllByText(/^เลขห้อง \(\d+ ห้อง\)$/);

            const chipsInTier1 = screen.getAllByRole('button', {name: 'A101'});
            fireEvent.click(chipsInTier1[0]);
            expect(tier1Label).toHaveTextContent('เลขห้อง (1 ห้อง)');
            expect(tier2Label).toHaveTextContent('เลขห้อง (0 ห้อง)');

            const chipsInTier2 = screen.getAllByRole('button', {name: 'A101'});
            fireEvent.click(chipsInTier2[1]);
            expect(tier1Label).toHaveTextContent('เลขห้อง (0 ห้อง)');
            expect(tier2Label).toHaveTextContent('เลขห้อง (1 ห้อง)');
        });

        it('clicking "เลือกทั้งหมด" assigns every generated room to that price tier', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('จำนวนห้อง ชั้นที่ 1'), {target: {value: '3'}});
            goToPrice();

            selectAllInTier();

            expect(screen.getByText('เลขห้อง (3 ห้อง)')).toBeInTheDocument();
        });

        it('clicking "เลือกทั้งหมด" on a second tier steals every room away from the first tier', () => {
            render(<RoomBatchCreateForm/>);
            goToPrice();
            fireEvent.click(screen.getByRole('button', {name: 'เพิ่มเรทราคา'}));
            const [tier1Label, tier2Label] = screen.getAllByText(/^เลขห้อง \(\d+ ห้อง\)$/);
            const [, selectAllTier2] = screen.getAllByRole('button', {name: 'เลือกทั้งหมด'});

            fireEvent.click(selectAllTier2);

            expect(tier1Label).toHaveTextContent('เลขห้อง (0 ห้อง)');
            expect(tier2Label).toHaveTextContent('เลขห้อง (10 ห้อง)');
        });

        it('clicking "ล้างที่เลือก" clears only that tier\'s room selection', () => {
            render(<RoomBatchCreateForm/>);
            goToPrice();
            fireEvent.click(screen.getByRole('button', {name: 'A101'}));
            expect(screen.getByText('เลขห้อง (1 ห้อง)')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', {name: 'ล้างที่เลือก'}));

            expect(screen.getByText('เลขห้อง (0 ห้อง)')).toBeInTheDocument();
        });

        it('Rule I: renders each floor of each building as its own labelled row inside a price tier', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('จำนวนอาคาร'), {target: {value: '2'}});
            fireEvent.change(screen.getAllByLabelText('จำนวนชั้น')[0], {target: {value: '2'}});
            goToPrice();

            const rows = screen.getAllByRole('group', {name: /^อาคาร [AB] ชั้น \d+$/});
            expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['อาคาร A ชั้น 1', 'อาคาร A ชั้น 2', 'อาคาร B ชั้น 1']);
            const floor2 = screen.getByRole('group', {name: 'อาคาร A ชั้น 2'});
            expect(within(floor2).getByRole('button', {name: 'A201'})).toBeInTheDocument();
            expect(within(floor2).queryByRole('button', {name: 'A101'})).not.toBeInTheDocument();
        });

        it('Rule E: blocks the summary until every room has a price, and shows how many rooms still have none', () => {
            render(<RoomBatchCreateForm/>);
            goToPrice();
            fillRate();

            expect(screen.getByRole('button', {name: 'ถัดไป: สรุป'})).toBeDisabled();
            expect(screen.getByText('เหลือ 10 ห้องที่ยังไม่ได้เลือกราคา')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', {name: 'A101'}));
            expect(screen.getByText('เหลือ 9 ห้องที่ยังไม่ได้เลือกราคา')).toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'ถัดไป: สรุป'})).toBeDisabled();

            selectAllInTier();
            expect(screen.queryByText(/ที่ยังไม่ได้เลือกราคา/)).not.toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'ถัดไป: สรุป'})).toBeEnabled();
        });

        it('Rule E: blocks the summary while a price tier rate is blank or zero', () => {
            render(<RoomBatchCreateForm/>);
            goToPrice();
            selectAllInTier();

            expect(screen.getByRole('button', {name: 'ถัดไป: สรุป'})).toBeDisabled();
            expect(screen.getByText('กรุณากรอกเรทราคาให้ครบ (มากกว่า 0)')).toBeInTheDocument();

            fillRate('0');
            expect(screen.getByRole('button', {name: 'ถัดไป: สรุป'})).toBeDisabled();

            fillRate('3500');
            expect(screen.getByRole('button', {name: 'ถัดไป: สรุป'})).toBeEnabled();
        });

        it('Rule F: treats rooms added after going back to step 1 as unpriced again', () => {
            render(<RoomBatchCreateForm/>);
            goToPrice();
            fillRate();
            selectAllInTier();
            expect(screen.getByRole('button', {name: 'ถัดไป: สรุป'})).toBeEnabled();

            back();
            back();
            fireEvent.change(screen.getByLabelText('จำนวนห้อง ชั้นที่ 1'), {target: {value: '12'}});
            goToPrice();

            expect(screen.getByText('เหลือ 2 ห้องที่ยังไม่ได้เลือกราคา')).toBeInTheDocument();
            expect(screen.getByRole('button', {name: 'ถัดไป: สรุป'})).toBeDisabled();
        });

        it('gives chips from different buildings a different colored dot', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('จำนวนอาคาร'), {target: {value: '2'}});
            goToPrice();

            const buildingAChip = screen.getByRole('button', {name: 'A101'});
            const buildingBChip = screen.getByRole('button', {name: 'B101'});
            const buildingADot = buildingAChip.querySelector('[data-testid="building-dot-A"]');
            const buildingBDot = buildingBChip.querySelector('[data-testid="building-dot-B"]');

            expect(buildingADot).not.toBeNull();
            expect(buildingBDot).not.toBeNull();
            expect(buildingADot?.className).not.toBe(buildingBDot?.className);
        });

        it('gives chips from different floors of the same building the same colored dot (level does not affect color)', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('จำนวนชั้น'), {target: {value: '2'}});
            goToPrice();

            const floor1Chip = screen.getByRole('button', {name: 'A101'});
            const floor2Chip = screen.getByRole('button', {name: 'A201'});
            const floor1Dot = floor1Chip.querySelector('[data-testid="building-dot-A"]');
            const floor2Dot = floor2Chip.querySelector('[data-testid="building-dot-A"]');

            expect(floor1Dot).not.toBeNull();
            expect(floor2Dot).not.toBeNull();
            expect(floor1Dot?.className).toBe(floor2Dot?.className);
        });

        it('gives the building dot a contrasting ring once its chip is selected, so it does not blend into the solid selected background', () => {
            render(<RoomBatchCreateForm/>);
            goToPrice();
            const chip = screen.getByRole('button', {name: 'A101'});
            const dot = chip.querySelector('[data-testid="building-dot-A"]');

            expect(dot?.className).not.toContain('ring-2');

            fireEvent.click(chip);
            expect(dot?.className).toContain('ring-2');
        });
    });

    describe('step 4 — สรุปและบันทึก', () => {
        it('submits a correctly shaped command for the default single building/floor/price-tier state', async () => {
            vi.mocked(roomBatchCreateAction).mockResolvedValueOnce({count: 10} as any);
            render(<RoomBatchCreateForm/>);

            goToSummary();
            save();

            await vi.waitFor(() => expect(roomBatchCreateAction).toHaveBeenCalledTimes(1));
            const command = vi.mocked(roomBatchCreateAction).mock.calls[0][0];
            expect(command.includeBuildingName).toBe(true);
            expect(command.includeFloorNumber).toBe(true);
            expect(command.excludedLocalSeqNumbers).toEqual([]);
            expect(command.buildings).toEqual([{name: 'A', floors: [{floorNumber: 1, roomCount: 10, excludedLocalSeqNumbers: []}]}]);
            expect(command.priceTiers).toEqual([{baseRent: 3500, roomNumbers: roomNames(10)}]);
            expect(command.occupiedRoomNumbers).toEqual([]);
        });

        it('submits occupiedRoomNumbers matching the rooms marked occupied in step 2', async () => {
            vi.mocked(roomBatchCreateAction).mockResolvedValueOnce({count: 10} as any);
            render(<RoomBatchCreateForm/>);

            goToStatus();
            fireEvent.click(screen.getByRole('button', {name: 'ห้อง A101'}));
            next('ตั้งราคา');
            fillRate();
            selectAllInTier();
            next('สรุป');
            save();

            await vi.waitFor(() => expect(roomBatchCreateAction).toHaveBeenCalledTimes(1));
            const command = vi.mocked(roomBatchCreateAction).mock.calls[0][0];
            expect(command.occupiedRoomNumbers).toEqual(['A101']);
        });

        it('Rule L: shows the summary without saving — the clicked "ถัดไป: สรุป" button is replaced by a new save button, never turned into a submit button', () => {
            const {container} = render(<RoomBatchCreateForm/>);
            goToPrice();
            fillRate();
            selectAllInTier();
            const nextButton = screen.getByRole('button', {name: 'ถัดไป: สรุป'});

            fireEvent.click(nextButton);

            // ในเบราว์เซอร์จริง React flush state (microtask) ก่อน default action ของคลิก — ถ้าปุ่ม "ถัดไป" ถูกใช้ซ้ำเป็น
            // ปุ่ม submit (React reuse DOM node เดิม แค่เปลี่ยน type เป็น submit) คลิกเดียวกันนั้นจะ submit ฟอร์มทันทีก่อน
            // user เห็นสรุป — (jsdom เลียนลำดับนี้ไม่ได้) จึงตรวจ invariant ที่กัน bug นี้แทน: ปุ่มที่ถูกคลิกต้องถูกถอดออกจาก DOM
            // และปุ่มบันทึกต้องเป็นคนละ node
            expect(screen.getByText('สรุปก่อนบันทึก')).toBeInTheDocument();
            expect(nextButton).not.toBeInTheDocument();
            expect(nextButton.isConnected).toBe(false);
            expect(container.querySelector('button[type="submit"]')).not.toBe(nextButton);
            expect(roomBatchCreateAction).not.toHaveBeenCalled();
        });

        it('Rule H: only offers the save button on the summary step, and never calls the action from steps 1-3', () => {
            const {container} = render(<RoomBatchCreateForm/>);
            const form = container.querySelector('form') as HTMLFormElement;

            fireEvent.submit(form);
            expect(container.querySelector('button[type="submit"]')).toBeNull();

            goToStatus();
            fireEvent.submit(form);
            expect(container.querySelector('button[type="submit"]')).toBeNull();

            next('ตั้งราคา');
            fillRate();
            selectAllInTier();
            fireEvent.submit(form);
            expect(container.querySelector('button[type="submit"]')).toBeNull();

            expect(roomBatchCreateAction).not.toHaveBeenCalled();

            next('สรุป');
            expect(container.querySelector('button[type="submit"]')).not.toBeNull();
        });

        it('Rule G: does not submit room names removed in step 1 after they were given a status or a price', async () => {
            vi.mocked(roomBatchCreateAction).mockResolvedValueOnce({count: 5} as any);
            render(<RoomBatchCreateForm/>);
            goToStatus();
            fireEvent.click(screen.getByRole('button', {name: 'ห้อง A110'}));
            next('ตั้งราคา');
            fillRate();
            selectAllInTier();

            back();
            back();
            fireEvent.change(screen.getByLabelText('จำนวนห้อง ชั้นที่ 1'), {target: {value: '5'}});
            goToPrice();
            next('สรุป');
            save();

            await vi.waitFor(() => expect(roomBatchCreateAction).toHaveBeenCalledTimes(1));
            const command = vi.mocked(roomBatchCreateAction).mock.calls[0][0];
            expect(command.priceTiers).toEqual([{baseRent: 3500, roomNumbers: roomNames(5)}]);
            expect(command.occupiedRoomNumbers).toEqual([]);
        });

        it('Rule J: shows the total, occupied/vacant counts and each price tier in the summary', () => {
            render(<RoomBatchCreateForm/>);
            goToStatus();
            fireEvent.click(screen.getByRole('button', {name: 'ห้อง A101'}));
            fireEvent.click(screen.getByRole('button', {name: 'ห้อง A102'}));
            next('ตั้งราคา');
            fillRate('3500');
            selectAllInTier();
            next('สรุป');

            expect(screen.getByTestId('summary-total-rooms')).toHaveTextContent('10');
            expect(screen.getByTestId('summary-occupied-rooms')).toHaveTextContent('2');
            expect(screen.getByTestId('summary-vacant-rooms')).toHaveTextContent('8');
            expect(screen.getByTestId('summary-tier-1')).toHaveTextContent('3,500');
            expect(screen.getByTestId('summary-tier-1')).toHaveTextContent('10 ห้อง');
            expect(screen.getByTestId('summary-building-A')).toHaveTextContent('10 ห้อง');
        });

        it('Rule J: jumps back to the matching step from a summary edit link, keeping everything entered', () => {
            render(<RoomBatchCreateForm/>);
            goToSummary();

            fireEvent.click(screen.getByRole('button', {name: 'แก้ไข สถานะ'}));

            expect(screen.getByText('ว่าง (10 ห้อง)')).toBeInTheDocument();
            expect(stepper().getByRole('button', {name: 'ขั้นตอนที่ 2: ตั้งสถานะ'})).toHaveAttribute('aria-current', 'step');
        });

        it('disables the whole form and shows a loading state while submitting', async () => {
            let resolveAction: (value: any) => void = () => {};
            vi.mocked(roomBatchCreateAction).mockReturnValueOnce(new Promise((resolve) => {
                resolveAction = resolve;
            }));
            render(<RoomBatchCreateForm/>);
            goToSummary();

            save();

            await waitFor(() => expect(screen.getByRole('button', {name: 'กำลังสร้าง...'})).toBeDisabled());
            expect(screen.getByRole('button', {name: 'ย้อนกลับ'})).toBeDisabled();
            expect(screen.getByRole('button', {name: 'แก้ไข สถานะ'})).toBeDisabled();

            resolveAction({count: 10});
            await waitFor(() => expect(screen.getByRole('button', {name: 'สร้างห้องพัก'})).not.toBeDisabled());
        });
    });

    describe('Rule K — stepper', () => {
        it('marks the current step and lists all four steps', () => {
            render(<RoomBatchCreateForm/>);
            const labels = ['สร้างห้อง', 'ตั้งสถานะ', 'ตั้งราคา', 'สรุป'];
            labels.forEach((label, i) => {
                expect(stepper().getByRole('button', {name: `ขั้นตอนที่ ${i + 1}: ${label}`})).toBeInTheDocument();
            });
            expect(stepper().getByRole('button', {name: 'ขั้นตอนที่ 1: สร้างห้อง'})).toHaveAttribute('aria-current', 'step');
            expect(stepper().getByRole('button', {name: 'ขั้นตอนที่ 2: ตั้งสถานะ'})).not.toHaveAttribute('aria-current');
        });

        it('lets the user click back to a completed step', () => {
            render(<RoomBatchCreateForm/>);
            goToPrice();

            fireEvent.click(stepper().getByRole('button', {name: 'ขั้นตอนที่ 1: สร้างห้อง'}));

            expect(screen.getByLabelText('จำนวนอาคาร')).toBeInTheDocument();
        });

        it('lets the user jump ahead only while every step before the target is valid', () => {
            render(<RoomBatchCreateForm/>);

            // step 1/2 ผ่านแล้ว → กระโดดไป step 3 ได้ แต่ step 4 ยังไม่ได้ เพราะยังไม่ได้เลือกราคา
            expect(stepper().getByRole('button', {name: 'ขั้นตอนที่ 3: ตั้งราคา'})).toBeEnabled();
            expect(stepper().getByRole('button', {name: 'ขั้นตอนที่ 4: สรุป'})).toBeDisabled();
            fireEvent.click(stepper().getByRole('button', {name: 'ขั้นตอนที่ 3: ตั้งราคา'}));
            expect(screen.getByLabelText('เรทราคา 1')).toBeInTheDocument();

            // step 1 ไม่ผ่าน (ชื่อห้องชน) → ไปข้างหน้าไม่ได้เลย
            fireEvent.click(stepper().getByRole('button', {name: 'ขั้นตอนที่ 1: สร้างห้อง'}));
            fireEvent.click(screen.getByRole('checkbox', {name: 'ชื่ออาคาร'}));
            fireEvent.click(screen.getByRole('checkbox', {name: 'เลขชั้น'}));
            fireEvent.change(screen.getByLabelText('จำนวนชั้น'), {target: {value: '2'}});
            expect(stepper().getByRole('button', {name: 'ขั้นตอนที่ 2: ตั้งสถานะ'})).toBeDisabled();
            expect(stepper().getByRole('button', {name: 'ขั้นตอนที่ 3: ตั้งราคา'})).toBeDisabled();
        });
    });

    describe('exclusion mode ("ใช้กับทุกอาคาร")', () => {
        const submitWithRate = async () => {
            goToSummary();
            save();
            await vi.waitFor(() => expect(roomBatchCreateAction).toHaveBeenCalledTimes(1));
            return vi.mocked(roomBatchCreateAction).mock.calls[0][0];
        };
        const toggleAllBuildings = () => fireEvent.click(screen.getByRole('checkbox', {name: 'ใช้กับทุกอาคาร'}));

        it('is checked by default: the global exclusion field is enabled and the per-floor field is rendered but disabled', () => {
            render(<RoomBatchCreateForm/>);
            expect(screen.getByRole('checkbox', {name: 'ใช้กับทุกอาคาร'})).toBeChecked();
            expect(screen.getByLabelText('ยกเว้นเลขห้อง')).toBeEnabled();
            expect(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 1')).toBeDisabled();
        });

        it('keeps both exclusion inputs rendered when toggled (no layout shift), only swapping which one is disabled', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('จำนวนชั้น'), {target: {value: '2'}});
            toggleAllBuildings();

            expect(screen.getByLabelText('ยกเว้นเลขห้อง')).toBeDisabled();
            expect(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 1')).toBeEnabled();
            expect(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 2')).toBeEnabled();

            toggleAllBuildings();

            expect(screen.getByLabelText('ยกเว้นเลขห้อง')).toBeEnabled();
            expect(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 1')).toBeDisabled();
            expect(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 2')).toBeDisabled();
        });

        it('keeps the text typed in the inactive mode field visible (disabled) instead of clearing it', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('ยกเว้นเลขห้อง'), {target: {value: '13'}});
            toggleAllBuildings();

            expect(screen.getByLabelText('ยกเว้นเลขห้อง')).toHaveValue('13');
            expect(screen.getByLabelText('ยกเว้นเลขห้อง')).toBeDisabled();
        });

        it('Rule H: submits only the global exclusion when checked, ignoring per-floor text typed earlier', async () => {
            vi.mocked(roomBatchCreateAction).mockResolvedValueOnce({count: 1} as any);
            render(<RoomBatchCreateForm/>);
            toggleAllBuildings();
            fireEvent.change(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 1'), {target: {value: '4'}});
            toggleAllBuildings();
            fireEvent.change(screen.getByLabelText('ยกเว้นเลขห้อง'), {target: {value: '13'}});

            const command = await submitWithRate();

            expect(command.excludedLocalSeqNumbers).toEqual([13]);
            expect(command.buildings[0].floors[0].excludedLocalSeqNumbers).toEqual([]);
        });

        it('Rule I: submits only per-floor exclusions when unchecked, ignoring the global text', async () => {
            vi.mocked(roomBatchCreateAction).mockResolvedValueOnce({count: 1} as any);
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('ยกเว้นเลขห้อง'), {target: {value: '13'}});
            toggleAllBuildings();
            fireEvent.change(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 1'), {target: {value: '4, 5'}});

            const command = await submitWithRate();

            expect(command.excludedLocalSeqNumbers).toEqual([]);
            expect(command.buildings[0].floors[0].excludedLocalSeqNumbers).toEqual([4, 5]);
        });

        it('Rule J: shows the preview example numbers skipping the floor-level excluded number', () => {
            render(<RoomBatchCreateForm/>);
            fireEvent.change(screen.getByLabelText('จำนวนห้อง ชั้นที่ 1'), {target: {value: '2'}});
            toggleAllBuildings();
            fireEvent.change(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 1'), {target: {value: '2'}});

            expect(screen.getByText('A101, A103')).toBeInTheDocument();
        });

        it('keeps the exclusion typed on an existing floor when the floor count is increased', () => {
            render(<RoomBatchCreateForm/>);
            toggleAllBuildings();
            fireEvent.change(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 1'), {target: {value: '4'}});
            fireEvent.change(screen.getByLabelText('จำนวนชั้น'), {target: {value: '2'}});

            expect(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 1')).toHaveValue('4');
            expect(screen.getByLabelText('ยกเว้นเลขห้อง ชั้นที่ 2')).toHaveValue('');
        });
    });
});
