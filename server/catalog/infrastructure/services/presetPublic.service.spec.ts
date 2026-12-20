import {describe, it, expect, vi} from 'vitest';
import {PresetPublicService} from './presetPublic.service';

vi.mock('@/server/share/libs/traceContext', () => ({getAuditContext: vi.fn()}));

import {getAuditContext} from '@/server/share/libs/traceContext';

describe('PresetPublicService', () => {
    it('listOrderOptions reads traceId/audit from ALS and forwards them to the use case', async () => {
        const options = {products: [], packTypes: [], presets: []};
        const useCase = {handle: vi.fn().mockResolvedValueOnce(options)};
        vi.mocked(getAuditContext).mockReturnValueOnce({traceId: 'trace-1', audit: {ip: '127.0.0.1', userAgent: 'ua'}});

        const result = await new PresetPublicService(useCase as never).listOrderOptions('ws-1');

        expect(useCase.handle).toHaveBeenCalledWith({workSpaceId: 'ws-1'}, 'trace-1', {ip: '127.0.0.1', userAgent: 'ua'});
        expect(result).toBe(options);
    });
});
