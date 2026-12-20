"use client"

import {useState} from "react"
import {useRouter} from "next/navigation"
import {t} from "i18next"
import {Cookie, Plus} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {MessageKeyMap} from "@/messages"
import {useRequirePermission} from "@/hooks/useRequirePermission"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"
import {IResponseProduct} from "@/server/catalog/applications/dto/product.dto"
import {productCreateAction} from "@/server/catalog/infrastructure/actions/productCreate.action"
import {CatalogNameDialog} from "@/components/catalog/catalog-name-dialog"
import {ProductCard} from "@/components/catalog/product-card"

const text = MessageKeyMap.content

// B2 — รายการแป้ง (การ์ด) + ไส้ข้างใน · ใช้บนมือถือได้ · หลังแก้ไขทุกครั้ง router.refresh() ให้ Server Component อ่านใหม่
export function ProductsPageClient({initialData, loadFailed = false}: { initialData: IResponseProduct[]; loadFailed?: boolean }) {
    useRequirePermission('view_product')
    const router = useRouter()
    const {hasPermission} = useDashboardProfile()
    const [isAdding, setIsAdding] = useState(false)
    const refresh = () => router.refresh()

    return (
        <>
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-foreground md:text-3xl">{t(text.productPageTitle)}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{t(text.productPageDescription)}</p>
                </div>
                {hasPermission('add_product') && (
                    <Button onClick={() => setIsAdding(true)} className="w-full sm:w-auto">
                        <Plus className="mr-1 h-4 w-4"/>{t(text.productPageAddProduct)}
                    </Button>
                )}
            </div>

            {loadFailed ? (
                <Card>
                    <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                        <p className="text-sm text-destructive">{t(text.productPageLoadError)}</p>
                        <Button variant="outline" onClick={refresh}>{t(text.productPageRetry)}</Button>
                    </CardContent>
                </Card>
            ) : initialData.length === 0 ? (
                <Card>
                    <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
                        <Cookie className="h-10 w-10 text-muted-foreground"/>
                        <p className="font-medium text-foreground">{t(text.productPageEmptyTitle)}</p>
                        <p className="text-sm text-muted-foreground">{t(text.productPageEmptyMessage)}</p>
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-4">
                    {initialData.map((product, index) => (
                        <ProductCard
                            key={product.id}
                            product={product}
                            isFirst={index === 0}
                            isLast={index === initialData.length - 1}
                            onChanged={refresh}
                        />
                    ))}
                </div>
            )}

            <CatalogNameDialog
                open={isAdding}
                onOpenChange={setIsAdding}
                title={t(text.productPageAddProductTitle)}
                label={t(text.productPageProductName)}
                placeholder={t(text.productPageProductNamePlaceholder)}
                submit={(name) => productCreateAction({name})}
                onSuccess={refresh}
            />
        </>
    )
}
