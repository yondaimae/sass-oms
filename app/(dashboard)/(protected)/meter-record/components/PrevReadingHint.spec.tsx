// @vitest-environment jsdom
import {beforeAll, describe, expect, it} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {PrevReadingHint} from './PrevReadingHint';

// APP-04a — เดือนแรกช่องเลขก่อนหน้าว่าง ต้องบอกว่าใส่เลขอะไร (docs/feature/launch/phase1-sales-launch.md § 7)
beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

describe('PrevReadingHint', () => {
    it('explains which number to put in the first-month previous reading field', () => {
        render(<PrevReadingHint/>);

        expect(screen.getByText('ใส่เลขมิเตอร์ที่จดไว้เดือนก่อน หรือเลขตอนผู้เช่าเข้าห้อง')).toBeInTheDocument();
    });
});
