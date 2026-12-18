// @vitest-environment jsdom
import {beforeAll, describe, expect, it} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {UtilityRateCoverageWarning} from './UtilityRateCoverageWarning';

// APP-04a — เตือน (ไม่บล็อก) เมื่อตั้งอัตราไม่ครบทั้งน้ำและไฟ (docs/feature/launch/phase1-sales-launch.md § 7)
beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

describe('UtilityRateCoverageWarning', () => {
    it('BR-51 (Rule G): warns that the water rate is missing when only electricity is set', () => {
        render(<UtilityRateCoverageWarning types={['ELECTRIC']}/>);

        expect(screen.getByRole('status')).toHaveTextContent('ยังไม่ได้ตั้งอัตราค่าน้ำ');
    });

    it('BR-51 (Rule G): warns that the electricity rate is missing when only water is set', () => {
        render(<UtilityRateCoverageWarning types={['WATER']}/>);

        expect(screen.getByRole('status')).toHaveTextContent('ยังไม่ได้ตั้งอัตราค่าไฟ');
    });

    it('shows nothing when both rates are set, or before any rate is set (the setup checklist covers that)', () => {
        const {container, rerender} = render(<UtilityRateCoverageWarning types={['WATER', 'ELECTRIC']}/>);
        expect(container).toBeEmptyDOMElement();

        rerender(<UtilityRateCoverageWarning types={[]}/>);
        expect(container).toBeEmptyDOMElement();
    });
});
