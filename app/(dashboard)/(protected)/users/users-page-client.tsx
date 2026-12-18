"use client"

import {useMemo, useState} from "react"
import {useRouter} from "next/navigation"
import {useForm} from "react-hook-form"
import {zodResolver} from "@hookform/resolvers/zod"
import {z} from "zod"
import {MoreHorizontal, Pencil, Plus, Search, Shield, Trash2, Users} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {Badge} from "@/components/ui/badge"
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select"
import {Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form"
import {Card, CardContent} from "@/components/ui/card"
import {toast} from "sonner"
import {t} from "i18next"
import {MessageKeyMap} from "@/messages"
import {useRequirePermission} from "@/hooks/useRequirePermission"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"
import {useFormAction} from "@/hooks/useFormAction"
import {handleActionResponse} from "@/server/share/libs/handleActionResponse"
import {userInviteSchema, assignableRoleSchema, UserInviteCommand} from "@/server/users/applications/dto/userManagement.dto"
import {userInviteAction} from "@/server/users/infrastructure/actions/userInvite.action"
import {userRoleChangeAction} from "@/server/users/infrastructure/actions/userRoleChange.action"
import {userRemoveAction} from "@/server/users/infrastructure/actions/userRemove.action"
import {MembershipWithProfile} from "@/server/users/domain/repositories/memberShip.repository"

const roleChangeSchema = z.object({roleId: assignableRoleSchema})
type RoleChangeFormData = z.infer<typeof roleChangeSchema>

const roleLabel: Record<string, string> = {
    OWNER: "เจ้าของ",
    OPERATOR: "ผู้ดูแล",
    USER: "พนักงาน",
    SUPER_ADMIN: "แอดมินระบบ",
}

const roleBadgeVariant: Record<string, string> = {
    OWNER: "bg-[var(--primary-light-3)] text-[var(--primary-3)]",
    OPERATOR: "bg-[var(--primary-light-2)] text-[var(--primary-2)]",
    USER: "bg-muted text-muted-foreground",
}

interface UsersPageClientProps {
    initialUsers: MembershipWithProfile[]
    currentProfileId: string | null
}

export function UsersPageClient({initialUsers, currentProfileId}: UsersPageClientProps) {
    useRequirePermission('view_user')
    const {hasPermission} = useDashboardProfile()
    const router = useRouter()

    const [searchQuery, setSearchQuery] = useState("")
    const [roleFilter, setRoleFilter] = useState<string>("all")
    const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false)
    const [editingUser, setEditingUser] = useState<MembershipWithProfile | null>(null)
    const [deletingUser, setDeletingUser] = useState<MembershipWithProfile | null>(null)
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
    const [isDeleting, setIsDeleting] = useState(false)

    const refresh = () => router.refresh()

    const inviteForm = useForm<UserInviteCommand>({
        resolver: zodResolver(userInviteSchema),
        defaultValues: {email: "", firstName: "", lastName: "", roleId: "OPERATOR"},
    })
    const {isLoading: isInviting, onSubmit: submitInvite} = useFormAction<UserInviteCommand>(
        userInviteAction,
        () => {
            setIsInviteDialogOpen(false)
            inviteForm.reset()
            refresh()
        },
        t(MessageKeyMap.success.save),
    )

    const roleForm = useForm<RoleChangeFormData>({
        resolver: zodResolver(roleChangeSchema),
        defaultValues: {roleId: "OPERATOR"},
    })
    const {isLoading: isChangingRole, onSubmit: submitRoleChange} = useFormAction<RoleChangeFormData>(
        (data) => userRoleChangeAction({membershipId: editingUser!.membershipId, roleId: data.roleId}),
        () => {
            setEditingUser(null)
            refresh()
        },
        t(MessageKeyMap.success.save),
    )

    const filteredUsers = useMemo(() => {
        return initialUsers.filter((user) => {
            const fullName = `${user.firstName} ${user.lastName}`.toLowerCase()
            const matchesSearch =
                fullName.includes(searchQuery.toLowerCase()) ||
                user.email.toLowerCase().includes(searchQuery.toLowerCase())
            const matchesRole = roleFilter === "all" || user.roleId === roleFilter
            return matchesSearch && matchesRole
        })
    }, [initialUsers, searchQuery, roleFilter])

    const totalUsers = initialUsers.length
    const ownerCount = useMemo(() => initialUsers.filter((u) => u.roleId === "OWNER").length, [initialUsers])

    const handleOpenEditDialog = (user: MembershipWithProfile) => {
        setEditingUser(user)
        // สมาชิก role USER เดิม (ตั้งไม่ได้แล้ว) เปิด dialog มาเป็น OPERATOR แทนค่าว่าง
        const parsed = assignableRoleSchema.safeParse(user.roleId)
        roleForm.reset({roleId: parsed.success ? parsed.data : "OPERATOR"})
    }

    const handleDeleteUser = async () => {
        if (!deletingUser) return
        setIsDeleting(true)
        try {
            const response = await userRemoveAction({membershipId: deletingUser.membershipId})
            handleActionResponse(response, undefined, t(MessageKeyMap.success.delete))
        } catch {
            toast.error(t(MessageKeyMap.error.common))
        } finally {
            setIsDeleting(false)
            setIsDeleteDialogOpen(false)
            setDeletingUser(null)
            refresh()
        }
    }

    const getInitials = (firstName: string, lastName: string) =>
        `${firstName[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase()

    const canAdd = hasPermission('add_user')
    const canChange = hasPermission('change_user')
    const canDelete = hasPermission('delete_user')

    const UserCard = ({user}: { user: MembershipWithProfile }) => {
        const isSelf = user.profileId === currentProfileId
        return (
            <Card className="border-border">
                <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                            <div
                                className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                                {getInitials(user.firstName, user.lastName)}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="font-medium text-foreground">{user.firstName} {user.lastName}</p>
                                <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                            </div>
                        </div>
                        {(canChange || canDelete) && (
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-8 w-8">
                                        <MoreHorizontal className="h-4 w-4"/>
                                        <span className="sr-only">Open menu</span>
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                    {canChange && (
                                        <DropdownMenuItem onClick={() => handleOpenEditDialog(user)} disabled={isSelf}>
                                            <Pencil className="mr-2 h-4 w-4"/>
                                            เปลี่ยน role
                                        </DropdownMenuItem>
                                    )}
                                    {canDelete && (
                                        <>
                                            <DropdownMenuSeparator/>
                                            <DropdownMenuItem
                                                className="text-destructive focus:text-destructive"
                                                disabled={isSelf}
                                                onClick={() => {
                                                    setDeletingUser(user)
                                                    setIsDeleteDialogOpen(true)
                                                }}
                                            >
                                                <Trash2 className="mr-2 h-4 w-4"/>
                                                ลบ
                                            </DropdownMenuItem>
                                        </>
                                    )}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        )}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Badge className={roleBadgeVariant[user.roleId] ?? roleBadgeVariant.USER}>
                            {roleLabel[user.roleId] ?? user.roleId}
                        </Badge>
                        {isSelf && <Badge variant="outline">คุณ</Badge>}
                    </div>
                </CardContent>
            </Card>
        )
    }

    return (
        <>
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-foreground md:text-3xl">เจ้าหน้าที่</h1>
                    <p className="mt-1 text-sm text-muted-foreground">จัดการผู้ใช้งานและสิทธิ์การเข้าถึง</p>
                </div>
                {canAdd && (
                    <Button
                        onClick={() => {
                            inviteForm.reset({email: "", firstName: "", lastName: "", roleId: "OPERATOR"})
                            setIsInviteDialogOpen(true)
                        }}
                        className="w-full bg-primary text-primary-foreground hover:bg-[var(--primary-hover)] sm:w-auto"
                    >
                        <Plus className="mr-2 h-4 w-4"/>
                        เพิ่มผู้ใช้
                    </Button>
                )}
            </div>

            <div className="mb-6 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
                <Card className="border-border">
                    <CardContent className="p-4 md:p-6">
                        <div className="flex items-center gap-3">
                            <div
                                className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 md:h-12 md:w-12">
                                <Users className="h-5 w-5 text-primary md:h-6 md:w-6"/>
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground md:text-sm">สมาชิกทั้งหมด</p>
                                <p className="text-xl font-bold text-foreground md:text-2xl">{totalUsers}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
                <Card className="border-border">
                    <CardContent className="p-4 md:p-6">
                        <div className="flex items-center gap-3">
                            <div
                                className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--primary-light-3)] md:h-12 md:w-12">
                                <Shield className="h-5 w-5 text-[var(--primary-3)] md:h-6 md:w-6"/>
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground md:text-sm">เจ้าของ</p>
                                <p className="text-xl font-bold text-foreground md:text-2xl">{ownerCount}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <Card className="mb-6 border-border">
                <CardContent className="p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                        <div className="relative flex-1">
                            <Search
                                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                            <Input
                                placeholder="ค้นหาด้วยชื่อหรืออีเมล..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="pl-9"
                            />
                        </div>
                        <Select value={roleFilter} onValueChange={setRoleFilter}>
                            <SelectTrigger className="w-full sm:w-[160px]">
                                <SelectValue placeholder="Role"/>
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">ทุก role</SelectItem>
                                <SelectItem value="OWNER">เจ้าของ</SelectItem>
                                <SelectItem value="OPERATOR">ผู้ดูแล</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </CardContent>
            </Card>

            <div className="space-y-3 md:hidden">
                {filteredUsers.length === 0 ? (
                    <Card className="border-border">
                        <CardContent className="flex flex-col items-center justify-center py-12">
                            <Users className="h-12 w-12 text-muted-foreground/50"/>
                            <p className="mt-4 text-sm text-muted-foreground">ไม่พบผู้ใช้</p>
                        </CardContent>
                    </Card>
                ) : (
                    filteredUsers.map((user) => <UserCard key={user.membershipId} user={user}/>)
                )}
            </div>

            <Card className="hidden border-border md:block">
                <CardContent className="p-0">
                    <Table>
                        <TableHeader>
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="w-[250px]">ชื่อ</TableHead>
                                <TableHead className="hidden lg:table-cell">อีเมล</TableHead>
                                <TableHead>Role</TableHead>
                                <TableHead className="w-[80px] text-right">การจัดการ</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {filteredUsers.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={4} className="h-32 text-center">
                                        <div className="flex flex-col items-center justify-center">
                                            <Users className="h-10 w-10 text-muted-foreground/50"/>
                                            <p className="mt-2 text-sm text-muted-foreground">ไม่พบผู้ใช้</p>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                filteredUsers.map((user) => {
                                    const isSelf = user.profileId === currentProfileId
                                    return (
                                        <TableRow key={user.membershipId}>
                                            <TableCell>
                                                <div className="flex items-center gap-3">
                                                    <div
                                                        className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                                                        {getInitials(user.firstName, user.lastName)}
                                                    </div>
                                                    <div>
                                                        <p className="font-medium text-foreground">
                                                            {user.firstName} {user.lastName}
                                                            {isSelf && <span className="ml-2 text-xs text-muted-foreground">(คุณ)</span>}
                                                        </p>
                                                        <p className="text-sm text-muted-foreground lg:hidden">{user.email}</p>
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="hidden text-muted-foreground lg:table-cell">
                                                {user.email}
                                            </TableCell>
                                            <TableCell>
                                                <Badge className={roleBadgeVariant[user.roleId] ?? roleBadgeVariant.USER}>
                                                    {roleLabel[user.roleId] ?? user.roleId}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                {(canChange || canDelete) && (
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button variant="ghost" size="icon" className="h-8 w-8">
                                                                <MoreHorizontal className="h-4 w-4"/>
                                                                <span className="sr-only">Open menu</span>
                                                            </Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            {canChange && (
                                                                <DropdownMenuItem onClick={() => handleOpenEditDialog(user)} disabled={isSelf}>
                                                                    <Pencil className="mr-2 h-4 w-4"/>
                                                                    เปลี่ยน role
                                                                </DropdownMenuItem>
                                                            )}
                                                            {canDelete && (
                                                                <>
                                                                    <DropdownMenuSeparator/>
                                                                    <DropdownMenuItem
                                                                        className="text-destructive focus:text-destructive"
                                                                        disabled={isSelf}
                                                                        onClick={() => {
                                                                            setDeletingUser(user)
                                                                            setIsDeleteDialogOpen(true)
                                                                        }}
                                                                    >
                                                                        <Trash2 className="mr-2 h-4 w-4"/>
                                                                        ลบ
                                                                    </DropdownMenuItem>
                                                                </>
                                                            )}
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    )
                                })
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>

            {/* Invite Dialog */}
            <Dialog open={isInviteDialogOpen} onOpenChange={setIsInviteDialogOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle>เพิ่มผู้ใช้</DialogTitle>
                        <DialogDescription>
                            ผู้ใช้ใหม่จะได้รับอีเมลให้ตั้งรหัสผ่านก่อนเข้าใช้งานครั้งแรก
                        </DialogDescription>
                    </DialogHeader>
                    <Form {...inviteForm}>
                        <form onSubmit={inviteForm.handleSubmit(submitInvite)} className="space-y-4">
                            <FormField
                                control={inviteForm.control}
                                name="firstName"
                                render={({field}) => (
                                    <FormItem>
                                        <FormLabel>ชื่อ</FormLabel>
                                        <FormControl>
                                            <Input placeholder="กรอกชื่อ" {...field} />
                                        </FormControl>
                                        <FormMessage/>
                                    </FormItem>
                                )}
                            />
                            <FormField
                                control={inviteForm.control}
                                name="lastName"
                                render={({field}) => (
                                    <FormItem>
                                        <FormLabel>นามสกุล</FormLabel>
                                        <FormControl>
                                            <Input placeholder="กรอกนามสกุล" {...field} />
                                        </FormControl>
                                        <FormMessage/>
                                    </FormItem>
                                )}
                            />
                            <FormField
                                control={inviteForm.control}
                                name="email"
                                render={({field}) => (
                                    <FormItem>
                                        <FormLabel>อีเมล</FormLabel>
                                        <FormControl>
                                            <Input type="email" placeholder="กรอกอีเมล" {...field} />
                                        </FormControl>
                                        {/* คนที่มีบัญชีอยู่แล้ว (ทั้งหอพักของคุณและของเจ้าอื่น) ถูกเพิ่มทันที ดู docs/feature/users/add-existing-member-to-workspace.md,
                                            docs/fix/users/add-member-from-other-tenant.md */}
                                        <FormDescription>
                                            ถ้าอีเมลนี้มีบัญชีในระบบอยู่แล้ว จะถูกเพิ่มเข้าหอพักนี้ทันทีโดยใช้ชื่อเดิม และได้รับอีเมลแจ้ง
                                        </FormDescription>
                                        <FormMessage/>
                                    </FormItem>
                                )}
                            />
                            <FormField
                                control={inviteForm.control}
                                name="roleId"
                                render={({field}) => (
                                    <FormItem>
                                        <FormLabel>Role</FormLabel>
                                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                                            <FormControl>
                                                <SelectTrigger>
                                                    <SelectValue placeholder="เลือก role"/>
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent>
                                                <SelectItem value="OWNER">เจ้าของ</SelectItem>
                                                <SelectItem value="OPERATOR">ผู้ดูแล</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <FormMessage/>
                                    </FormItem>
                                )}
                            />
                            <DialogFooter className="flex-col gap-2 sm:flex-row">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setIsInviteDialogOpen(false)}
                                    className="w-full sm:w-auto"
                                >
                                    ยกเลิก
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={isInviting}
                                    className="w-full bg-primary text-primary-foreground hover:bg-[var(--primary-hover)] sm:w-auto"
                                >
                                    เพิ่มผู้ใช้
                                </Button>
                            </DialogFooter>
                        </form>
                    </Form>
                </DialogContent>
            </Dialog>

            {/* Role Change Dialog */}
            <Dialog open={!!editingUser} onOpenChange={(open) => !open && setEditingUser(null)}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle>เปลี่ยน role</DialogTitle>
                        <DialogDescription>
                            เปลี่ยน role ของ {editingUser?.firstName} {editingUser?.lastName}
                        </DialogDescription>
                    </DialogHeader>
                    <Form {...roleForm}>
                        <form onSubmit={roleForm.handleSubmit(submitRoleChange)} className="space-y-4">
                            <FormField
                                control={roleForm.control}
                                name="roleId"
                                render={({field}) => (
                                    <FormItem>
                                        <FormLabel>Role</FormLabel>
                                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                                            <FormControl>
                                                <SelectTrigger>
                                                    <SelectValue placeholder="เลือก role"/>
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent>
                                                <SelectItem value="OWNER">เจ้าของ</SelectItem>
                                                <SelectItem value="OPERATOR">ผู้ดูแล</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <FormMessage/>
                                    </FormItem>
                                )}
                            />
                            <DialogFooter className="flex-col gap-2 sm:flex-row">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setEditingUser(null)}
                                    className="w-full sm:w-auto"
                                >
                                    ยกเลิก
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={isChangingRole}
                                    className="w-full bg-primary text-primary-foreground hover:bg-[var(--primary-hover)] sm:w-auto"
                                >
                                    บันทึก
                                </Button>
                            </DialogFooter>
                        </form>
                    </Form>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle>ลบผู้ใช้</DialogTitle>
                        <DialogDescription>
                            ต้องการลบ {deletingUser?.firstName} {deletingUser?.lastName} ออกจากหอพักนี้ใช่หรือไม่?
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="flex-col gap-2 sm:flex-row">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                                setIsDeleteDialogOpen(false)
                                setDeletingUser(null)
                            }}
                            className="w-full sm:w-auto"
                        >
                            ยกเลิก
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            disabled={isDeleting}
                            onClick={handleDeleteUser}
                            className="w-full sm:w-auto"
                        >
                            ลบผู้ใช้
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
