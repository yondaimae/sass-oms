// หน้าแรกหลังออกจากระบบ — ใช้ร่วมกันระหว่าง client (useSignOut: full-page navigation มาที่นี่) และ proxy (ใส่ Clear-Site-Data)
// เครื่องใช้ร่วมกันในสำนักงานหอ ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
export const SIGNED_OUT_PARAM = 'signedOut';
export const SIGNED_OUT_URL = `/signin?${SIGNED_OUT_PARAM}=1`;
// best-effort: Chromium/Firefox ล้าง HTTP cache + localStorage/sessionStorage/IndexedDB ของ origin นี้ — Safari รองรับไม่ครบ จึงไม่ใช่ชั้นเดียว
export const CLEAR_SITE_DATA_VALUE = '"cache", "storage"';
