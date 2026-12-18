import {describe, it, expect, vi} from 'vitest';
import {WorkSpaceFindNameOrchestrator} from './workSpaceFindName.orchestrator';
import {WorkSpaceEntity} from '@/server/tenant/domain/entities/workSpace.entity';

// อีเมลแจ้งคนที่ถูกเพิ่มเข้าหอพักต้องบอกชื่อหอพัก ดู docs/fix/users/add-member-from-other-tenant.md
describe('WorkSpaceFindNameOrchestrator', () => {
    it('returns the name of the workspace', async () => {
        const repo = {findById: vi.fn().mockResolvedValue(WorkSpaceEntity.create({id: 'ws-1', name: 'หอพักสุขใจ', tenantId: 't-1'}))};
        expect(await new WorkSpaceFindNameOrchestrator(repo).execute('ws-1')).toBe('หอพักสุขใจ');
        expect(repo.findById).toHaveBeenCalledWith('ws-1');
    });

    it('returns null for a workspace that does not exist (or was deleted)', async () => {
        const repo = {findById: vi.fn().mockResolvedValue(null)};
        expect(await new WorkSpaceFindNameOrchestrator(repo).execute('gone')).toBeNull();
    });
});
