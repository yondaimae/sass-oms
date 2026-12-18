"use client";

import i18next from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import React, {useEffect} from "react";
import {I18nextProvider as Provider, initReactI18next} from "react-i18next";
import {getOptions} from "./settings";

interface I18nProviderProps {
    children: React.ReactNode;
    language: string;
}

if (!i18next.isInitialized) {
    i18next
        .use(initReactI18next)
        .use(LanguageDetector)
        .init({
            ...getOptions(),
            detection: {
                caches: ["cookie"],
            },
        });
}

export function I18nProvider({children, language}: I18nProviderProps) {
    useEffect(() => {
        if (i18next.resolvedLanguage !== language) {
            i18next.changeLanguage(language);
        }
    }, [language]);

    return <Provider i18n={i18next}>{children}</Provider>;
}
