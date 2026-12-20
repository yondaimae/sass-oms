import type {Metadata} from 'next'
import {Analytics} from '@vercel/analytics/next'
import './globals.css'
import {Toaster} from "sonner";
import {detectLanguage} from "@/app/i18n/server";
import {I18nProvider} from "@/app/i18n/i18n-context";
import {TourProvider} from "@/components/tour/tour-provider";
import {BfcacheReload} from "@/components/auth/bfcache-reload";
import {PRODUCT} from "@/server/share/config/product"

export const metadata: Metadata = {
    title: PRODUCT.name,
    description: 'จดออเดอร์ร้านขนม',
    generator: 'v0.app',
    icons: {
        // ชุดจาก favicon.io (พื้นโปร่งใส) ใน public/favicon_io/ — proxy.ts ข้ามไฟล์ .ico/.png/.webmanifest ให้หน้า signin ได้ไอคอนด้วย
        icon: [
            {url: '/favicon_io/favicon.ico', sizes: 'any'},
            {url: '/favicon_io/favicon-16x16.png', sizes: '16x16', type: 'image/png'},
            {url: '/favicon_io/favicon-32x32.png', sizes: '32x32', type: 'image/png'},
        ],
        apple: '/favicon_io/apple-touch-icon.png',
    },
    manifest: '/favicon_io/site.webmanifest',
}

export default async function RootLayout({
                                             children,
                                         }: Readonly<{
    children: React.ReactNode
}>) {
    const lng = await detectLanguage();

    return (
        <I18nProvider language={lng}>
            <html lang="en" className="bg-background">
            <head>
                <link
                    href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&display=swap"
                    rel="stylesheet"
                />
            </head>
            <body className="font-sans antialiased">
            {/* เครื่องใช้ร่วมกัน: หน้าที่ restore จาก bfcache ถูกโหลดใหม่ให้ server ตัดสิน session — docs/fix/cache/onboarding-checklist-stale-across-replicas.md */}
            <BfcacheReload/>
            <TourProvider>
                {children}
            </TourProvider>
            {process.env.NODE_ENV === 'production' && <Analytics/>}
            <Toaster richColors position="top-right"/>
            </body>
            </html>
        </I18nProvider>
    )
}
