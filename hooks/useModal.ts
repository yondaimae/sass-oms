import {useCallback, useState} from 'react';

interface UseModalOptions {
    title?: string;
    headerVisible?: boolean;
    footerVisible?: boolean;
    size?: string;
    centered?: boolean;
    customClass?: string;
    bodyClass?: string;
    buttonLabel?: string;
    onConfirm?: () => void;
    onClose?: () => void;
}

interface UseModalReturn {
    isOpen: boolean;
    open: () => void;
    close: () => void;
    toggle: () => void;
    modalData: {
        isOpen: boolean;
        header?: boolean;
        class?: string;
        footer?: boolean;
        toggler: () => void;
        title?: string;
        size?: string;
        bodyClass?: string;
        button?: string;
        center?: boolean;
    };
}

export const useModal = (options: UseModalOptions = {}): UseModalReturn => {
    const [isOpen, setIsOpen] = useState(false);

    const open = useCallback(() => {
        setIsOpen(true);
    }, []);

    const close = useCallback(() => {
        setIsOpen(false);
        options.onClose?.();
    }, [options]);

    const toggle = useCallback(() => {
        setIsOpen((prev) => {
            if (prev) {
                options.onClose?.();
            }
            return !prev
        });
    }, [options]);

    const modalData = {
        isOpen,
        header: options.headerVisible ?? true,
        class: options.customClass,
        footer: options.footerVisible ?? true,
        toggler: toggle,
        title: options.title,
        size: options.size || 'md',
        bodyClass: options.bodyClass,
        button: options.buttonLabel,
        center: options.centered ?? true,
    };

    return {
        isOpen,
        open,
        close,
        toggle,
        modalData,
    };
};
