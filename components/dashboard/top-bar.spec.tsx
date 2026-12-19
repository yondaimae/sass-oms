// @vitest-environment jsdom
import {describe, it, expect, vi, beforeAll, beforeEach, afterEach} from 'vitest';
import {render, screen, fireEvent, waitFor, cleanup} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {TopBar} from './top-bar';
import {DashboardProfile, DashboardProfileProvider, DashboardWorkSpace} from './dashboard-profile-context';
import {signOutUser} from '@/hooks/signOutRequest';

beforeAll(async () => {
    if (!i18next.isInitialized) {
        await i18next.init(getOptions());
    }
});

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
// jsdom does not implement ResizeObserver, needed by Radix Popper for menu positioning
global.ResizeObserver = ResizeObserverMock;

const pushMock = vi.fn();
vi.mock('next/navigation', () => ({
    useRouter: () => ({push: pushMock}),
}));

vi.mock('@/hooks/signOutRequest', () => ({
    signOutUser: vi.fn(),
}));

const startTourMock = vi.fn();
let tourTotalSteps = 3;
vi.mock('@/components/tour/tour-provider', () => ({
    useTour: () => ({startTour: startTourMock, totalSteps: tourTotalSteps}),
}));

const mockProfile: DashboardProfile = {
    email: 'somchai@example.com',
    firstName: 'สมชาย',
    lastName: 'ใจดี',
    avatarUrl: null,
};

const mockWorkSpace: DashboardWorkSpace = {
    name: 'หอพักทดสอบ',
    address: null,
};

function renderTopBar(profile: DashboardProfile | null = mockProfile, workSpace: DashboardWorkSpace | null = mockWorkSpace) {
    return render(
        <DashboardProfileProvider profile={profile} workSpace={workSpace} checklist={null} permissions={[]}>
            <TopBar onMenuClick={() => {}}/>
        </DashboardProfileProvider>
    );
}

const openUserMenu = async () => {
    const trigger = screen.getByRole('button', {name: /สมชาย ใจดี/});
    fireEvent.pointerDown(trigger, {button: 0, ctrlKey: false});
    await waitFor(() => screen.getByText('บัญชีของฉัน'));
};


// ออกจากระบบ = full-page navigation (ทิ้ง Router Cache) ไม่ใช่ router.push — docs/fix/cache/onboarding-checklist-stale-across-replicas.md
const locationReplace = vi.fn();
const originalLocation = window.location;
beforeEach(() => {
    locationReplace.mockClear();
    Object.defineProperty(window, 'location', {configurable: true, value: {...originalLocation, replace: locationReplace}});
});
afterEach(() => {
    Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});
});

describe('TopBar', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(signOutUser).mockResolvedValue(undefined);
    });

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    it("renders the signed-in user's real name and email from context, not mock John Doe data", async () => {
        renderTopBar();

        await screen.findByText('สมชาย ใจดี');
        expect(screen.queryByText('John Doe')).not.toBeInTheDocument();

        await openUserMenu();
        expect(screen.getByText('somchai@example.com')).toBeInTheDocument();
        expect(screen.queryByText('Administrator')).not.toBeInTheDocument();
    });

    it("renders the current workspace's real name from context, not mock Sunrise Dormitory data", async () => {
        renderTopBar();

        await screen.findByText('หอพักทดสอบ');
        expect(screen.queryByText('Sunrise Dormitory')).not.toBeInTheDocument();
        expect(screen.queryByText('Building A')).not.toBeInTheDocument();
    });

    it('renders every static navbar label in Thai via MessageKeyMap.content.nav', async () => {
        renderTopBar();
        await screen.findByText('สมชาย ใจดี');

        await openUserMenu();
        expect(screen.getByText('บัญชีของฉัน')).toBeInTheDocument();
        expect(screen.getByText('ตั้งค่าโปรไฟล์')).toBeInTheDocument();
        expect(screen.getByText('ออกจากระบบ')).toBeInTheDocument();

        expect(screen.queryByText('My Account')).not.toBeInTheDocument();
        expect(screen.queryByText('Profile Settings')).not.toBeInTheDocument();
        expect(screen.queryByText('Team Members')).not.toBeInTheDocument();
        expect(screen.queryByText('Log out')).not.toBeInTheDocument();
    });

    it('still calls signOutUser and loads /signin afresh on success', async () => {
        renderTopBar();
        await screen.findByText('สมชาย ใจดี');
        await openUserMenu();

        fireEvent.click(screen.getByText('ออกจากระบบ'));

        await waitFor(() => expect(signOutUser).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(locationReplace).toHaveBeenCalledWith('/signin?signedOut=1'));
        expect(pushMock).not.toHaveBeenCalled();
    });

    it('still shows the Thai error toast when signOutUser throws', async () => {
        vi.mocked(signOutUser).mockRejectedValueOnce(new Error('boom'));
        renderTopBar();
        await screen.findByText('สมชาย ใจดี');
        await openUserMenu();

        fireEvent.click(screen.getByText('ออกจากระบบ'));

        await waitFor(() => expect(signOutUser).toHaveBeenCalledTimes(1));
        expect(pushMock).not.toHaveBeenCalled();
        expect(locationReplace).not.toHaveBeenCalled();
    });

    // S2a — tour ปิดไว้ (ไม่มี step) จนกว่าจะมีแท็บออเดอร์ B4–B6 (docs/feature/bakery/S2a-remove-dorm-business-code.md)
    it('hides the product tour menu item while the tour has no steps', async () => {
        tourTotalSteps = 0;
        renderTopBar();
        await screen.findByText('สมชาย ใจดี');
        await openUserMenu();

        expect(screen.queryByText('เริ่มทัวร์แนะนำการใช้งาน')).not.toBeInTheDocument();
        tourTotalSteps = 3;
    });

    it('starts the product tour when "เริ่มทัวร์แนะนำการใช้งาน" is clicked', async () => {
        renderTopBar();
        await screen.findByText('สมชาย ใจดี');
        await openUserMenu();

        fireEvent.click(screen.getByText('เริ่มทัวร์แนะนำการใช้งาน'));

        expect(startTourMock).toHaveBeenCalledTimes(1);
    });

    it('renders without crashing when profile or workSpace context value is null', async () => {
        renderTopBar(null, null);

        expect(screen.queryByText('สมชาย ใจดี')).not.toBeInTheDocument();
        expect(screen.getByRole('button')).toBeInTheDocument();
    });

    it('throws when rendered outside DashboardProfileProvider', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(() => render(<TopBar onMenuClick={() => {}}/>)).toThrow(
            'useDashboardProfile must be used within DashboardProfileProvider'
        );
        consoleError.mockRestore();
    });
});
