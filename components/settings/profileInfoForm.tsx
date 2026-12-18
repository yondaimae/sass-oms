import {useEffect, useState} from "react";
import {Loader2, Save, Upload, User as UserIcon, X} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
import {Input} from "@/components/ui/input";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {useFormAction} from "@/hooks/useFormAction";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {ResponseError} from "@/server/share/dto/share.dto";
import {ProfileUpdateCommand, ProfileUpdateSchema} from "@/server/users/applications/dto/profile.dto";
import {profileUpdateAction} from "@/server/users/infrastructure/actions/profileUpdate.action";
import {AVATAR_BUCKET, AVATAR_FOLDER} from "@/server/share/constants/storageBuckets";
import {storageUploadAction} from "@/server/storage/infrastructure/actions/storageUpload.action";
import {validateFileSize} from "@/server/share/libs/helper";
import {toast} from "sonner";

const MAX_AVATAR_SIZE_MB = 2;

const defaultValues: ProfileUpdateCommand = {
    firstName: "",
    lastName: "",
    phone: "",
    avatarPath: null,
};

export interface ProfileInfoFormProps {
    onSuccess: () => void;
    email?: string;
    defaultValues?: ProfileUpdateCommand;
    // signed URL ของรูปปัจจุบัน — แสดง preview อย่างเดียว ไม่ส่งกลับ server (docs/fix/storage/client-supplied-logo-avatar-url.md)
    currentAvatarUrl?: string | null;
}

export default function ProfileInfoForm({onSuccess, email, defaultValues: initialValues, currentAvatarUrl}: ProfileInfoFormProps) {
    const [file, setFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    const form = useForm<ProfileUpdateCommand>({
        resolver: zodResolver(ProfileUpdateSchema),
        defaultValues: {...defaultValues, ...initialValues},
    });

    useEffect(() => {
        if (initialValues) {
            form.reset({...defaultValues, ...initialValues});
        }
    }, [initialValues, form]);

    const {isLoading, onSubmit} = useFormAction<ProfileUpdateCommand>(
        async (command): Promise<void | ResponseError> => {
            let avatarPath = command.avatarPath;

            if (file) {
                const uploadRes = await storageUploadAction({file, bucket: AVATAR_BUCKET, folder: AVATAR_FOLDER});
                if (isResponseError(uploadRes)) return uploadRes;
                avatarPath = (uploadRes as { path: string }).path;
            }

            return await profileUpdateAction({
                ...command,
                avatarPath,
            });
        },
        () => {
            setFile(null);
            setPreviewUrl(null);
            onSuccess();
        },
        t(MessageKeyMap.success.save)
    );

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        const sizeError = validateFileSize(f, MAX_AVATAR_SIZE_MB);
        if (sizeError) {
            toast.error(sizeError);
            return;
        }
        setFile(f);
        setPreviewUrl(URL.createObjectURL(f));
    };

    const handleRemoveFile = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setFile(null);
        setPreviewUrl(null);
    };

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <div className="flex flex-col items-center gap-4 sm:flex-row">
                    <div
                        className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted">
                        {previewUrl || currentAvatarUrl ? (
                            <img
                                src={previewUrl ?? currentAvatarUrl ?? undefined}
                                alt="รูปโปรไฟล์"
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            <UserIcon className="h-8 w-8 text-muted-foreground"/>
                        )}
                    </div>
                    <div className="text-center sm:text-left">
                        <p className="font-medium text-foreground">รูปโปรไฟล์</p>
                        <p className="text-sm text-muted-foreground">PNG, JPG ขนาดไม่เกิน 2MB</p>
                        <div className="mt-2 flex items-center justify-center gap-2 sm:justify-start">
                            <label className="cursor-pointer">
                                <span
                                    className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-1.5 text-sm font-medium hover:bg-muted">
                                    <Upload className="h-4 w-4"/>
                                    เปลี่ยนรูป
                                </span>
                                <input type="file" accept="image/*" className="hidden" onChange={handleFileChange}/>
                            </label>
                            {previewUrl && (
                                <Button type="button" variant="ghost" size="sm" onClick={handleRemoveFile}>
                                    <X className="mr-1 h-4 w-4"/>
                                    ยกเลิก
                                </Button>
                            )}
                        </div>
                    </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                        control={form.control}
                        name="firstName"
                        render={({field}) => (
                            <FormItem>
                                <FormLabel>ชื่อ</FormLabel>
                                <FormControl>
                                    <Input placeholder="ชื่อจริง" disabled={isLoading} {...field}/>
                                </FormControl>
                                <FormMessage/>
                            </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="lastName"
                        render={({field}) => (
                            <FormItem>
                                <FormLabel>นามสกุล</FormLabel>
                                <FormControl>
                                    <Input placeholder="นามสกุล" disabled={isLoading} {...field}/>
                                </FormControl>
                                <FormMessage/>
                            </FormItem>
                        )}
                    />
                </div>

                <FormItem>
                    <FormLabel>อีเมล</FormLabel>
                    <FormControl>
                        <Input value={email ?? ""} readOnly disabled className="bg-muted cursor-not-allowed"/>
                    </FormControl>
                    <p className="text-xs text-muted-foreground">ติดต่อผู้ดูแลระบบเพื่อเปลี่ยนอีเมล</p>
                </FormItem>

                <FormField
                    control={form.control}
                    name="phone"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>เบอร์โทรศัพท์</FormLabel>
                            <FormControl>
                                <Input placeholder="08xxxxxxxx" disabled={isLoading} {...field}
                                       value={field.value ?? ""}/>
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />

                <Button type="submit" disabled={isLoading} className="w-full sm:w-auto">
                    {isLoading ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
                            กำลังบันทึก...
                        </>
                    ) : (
                        <>
                            <Save className="mr-2 h-4 w-4"/>
                            บันทึก
                        </>
                    )}
                </Button>
            </form>
        </Form>
    );
}
