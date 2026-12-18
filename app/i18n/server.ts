import acceptLanguage from "accept-language";
import {createInstance} from "i18next";
import {cookies as getCookies, headers as getHeaders} from "next/headers";
import {cache} from "react";
import "server-only";
import {fallbackLng, getOptions, languages} from "./settings";

acceptLanguage.languages(languages);

const cookieName = "i18next";

async function initServerI18next(ns: string | undefined) {
    const i18nInstance = createInstance();
    await i18nInstance.init(getOptions(ns));
    return i18nInstance;
}

export async function detectLanguage() {
    const cookies = await getCookies();
    const headers = await getHeaders();

    let language;
    if (cookies.has(cookieName)) {
        language = acceptLanguage.get(cookies.get(cookieName)?.value);
    }
    if (!language) {
        language = acceptLanguage.get(headers.get("Accept-Language"));
    }
    if (!language) {
        language = fallbackLng;
    }
    return language;
}

export const getServerTranslations = cache(async (ns: string, options: { keyPrefix?: string } = {}) => {
    const language = await detectLanguage();
    const i18nextInstance = await initServerI18next(ns);
    return {
        t: i18nextInstance.getFixedT(language, ns, options.keyPrefix),
        i18n: i18nextInstance,
    };
});
