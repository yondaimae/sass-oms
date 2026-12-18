import {t} from "i18next";
import {MessageKeyMap} from "@/messages";

// APP-04a — เดือนแรก (ยังไม่มีเลขก่อนหน้า) ช่องเลขก่อนหน้าให้กรอกเอง — บอกว่าใส่เลขอะไร
export function PrevReadingHint() {
    return <p className="mt-1 text-xs text-muted-foreground">{t(MessageKeyMap.content.meterPrevReadingHint)}</p>;
}
