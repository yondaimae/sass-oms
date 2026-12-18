// @vitest-environment jsdom
import {describe, it, expect, vi} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('@/server/tenant/infrastructure/actions/workSpaceProfileUpdate.action', () => ({workSpaceProfileUpdateAction: vi.fn()}));
vi.mock('@/server/storage/infrastructure/actions/storageUpload.action', () => ({storageUploadAction: vi.fn()}));

import WorkSpaceProfileForm from './profileForm';

// ดู docs/fix/tenant/workspace-description-in-settings.md
describe('WorkSpaceProfileForm', () => {
    it('Rule D: shows the current description in the information form', () => {
        render(
            <WorkSpaceProfileForm
                onSuccess={vi.fn()}
                defaultValues={{name: 'หอพักสบายดี', description: 'ใกล้มหาวิทยาลัย', address: '', mobile: '', phone: ''}}
            />,
        );

        expect(screen.getByLabelText('คำอธิบาย (ไม่บังคับ)')).toHaveValue('ใกล้มหาวิทยาลัย');
    });
});
