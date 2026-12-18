import {th} from "@/messages";

export const fallbackLng = "th";
export const languages = ["th"];
export const defaultNS = "translation";

export function getOptions(ns = defaultNS) {
    return {
        supportedLngs: languages,
        fallbackLng,
        fallbackNS: defaultNS,
        defaultNS,
        ns,
        resources: {
            th: {translation: th},
        },
    };
}
