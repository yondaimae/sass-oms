// @vitest-environment jsdom
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {act, renderHook, waitFor} from '@testing-library/react';
import {useInvoiceShareImage} from './useInvoiceShareImage';
import {buildInvoiceShareImage, InvoiceShareImage, InvoiceShareSource} from './invoiceShareImage';

// แชร์บิลบนมือถือ — docs/fix/billing/share-invoice-image-mobile.md
vi.mock('./invoiceShareImage', () => ({buildInvoiceShareImage: vi.fn()}));

const sourceFor = (roomNumber: string) => ({roomNumber} as InvoiceShareSource);
const imageFor = (roomNumber: string): InvoiceShareImage => ({
    file: new File(['x'], `invoice-${roomNumber}.png`, {type: 'image/png'}),
    dataUrl: `data:image/png;base64,${roomNumber}`,
});
const deferred = <T, >() => {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return {promise, resolve, reject};
};

describe('useInvoiceShareImage', () => {
    beforeEach(() => vi.mocked(buildInvoiceShareImage).mockReset());

    it('stays idle and builds nothing without a sharable invoice', () => {
        const {result} = renderHook(() => useInvoiceShareImage(null));
        expect(result.current.status).toBe('idle');
        expect(buildInvoiceShareImage).not.toHaveBeenCalled();
    });

    it('Rule A: starts preparing as soon as a source is given and becomes ready with the image', async () => {
        const pending = deferred<InvoiceShareImage>();
        vi.mocked(buildInvoiceShareImage).mockReturnValueOnce(pending.promise);
        const source = sourceFor('A101');
        const {result} = renderHook(() => useInvoiceShareImage(source));

        expect(result.current.status).toBe('preparing');
        expect(buildInvoiceShareImage).toHaveBeenCalledWith(source);

        await act(async () => pending.resolve(imageFor('A101')));
        expect(result.current.status).toBe('ready');
        expect(result.current.image?.file.name).toBe('invoice-A101.png');
    });

    it('Rule G: discards an image prepared for a previously opened room', async () => {
        const first = deferred<InvoiceShareImage>();
        const second = deferred<InvoiceShareImage>();
        vi.mocked(buildInvoiceShareImage).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const a = sourceFor('A101');
        const b = sourceFor('A102');
        const {result, rerender} = renderHook(({source}) => useInvoiceShareImage(source), {initialProps: {source: a}});

        rerender({source: b});
        await act(async () => second.resolve(imageFor('A102')));
        await act(async () => first.resolve(imageFor('A101')));

        expect(result.current.image?.file.name).toBe('invoice-A102.png');
    });

    it('reports an error and builds again on retry', async () => {
        vi.mocked(buildInvoiceShareImage)
            .mockRejectedValueOnce(new Error('toBlob failed'))
            .mockResolvedValueOnce(imageFor('A101'));
        const source = sourceFor('A101');
        const {result} = renderHook(() => useInvoiceShareImage(source));

        await waitFor(() => expect(result.current.status).toBe('error'));
        act(() => result.current.retry());
        await waitFor(() => expect(result.current.status).toBe('ready'));
        expect(buildInvoiceShareImage).toHaveBeenCalledTimes(2);
    });
});
