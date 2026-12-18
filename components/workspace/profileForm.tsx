import {useEffect, useState} from "react";
import {Building2, Loader2, Save, Upload, X} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {useFormAction} from "@/hooks/useFormAction";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {ResponseError} from "@/server/share/dto/share.dto";
import {
    WorkSpaceProfileUpdateCommand,
    WorkSpaceProfileUpdateSchema
} from "@/server/tenant/applications/dto/workSpace.dto";
import {workSpaceProfileUpdateAction} from "@/server/tenant/infrastructure/actions/workSpaceProfileUpdate.action";
import {WORKSPACE_BUCKET, WORKSPACE_LOGO_FOLDER} from "@/server/share/constants/storageBuckets";
import {storageUploadAction} from "@/server/storage/infrastructure/actions/storageUpload.action";
import {validateFileSize} from "@/server/share/libs/helper";
import {toast} from "sonner";

const MAX_LOGO_SIZE_MB = 2;

const defaultValues: WorkSpaceProfileUpdateCommand = {
    name: "",
    description: "",
    logoPath: null,
    address: "",
    mobile: "",
    phone: "",
};

export interface WorkSpaceProfileFormProps {
    onSuccess: () => void;
    defaultValues?: WorkSpaceProfileUpdateCommand;
    // signed URL ของโลโก้ปัจจุบัน — แสดง preview อย่างเดียว ไม่ส่งกลับ server (docs/fix/storage/client-supplied-logo-avatar-url.md)
    currentLogoUrl?: string | null;
}

export default function WorkSpaceProfileForm({onSuccess, defaultValues: initialValues, currentLogoUrl}: WorkSpaceProfileFormProps) {
    const [file, setFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    const form = useForm<WorkSpaceProfileUpdateCommand>({
        resolver: zodResolver(WorkSpaceProfileUpdateSchema),
        defaultValues: {...defaultValues, ...initialValues},
    });

    useEffect(() => {
        if (initialValues) {
            form.reset({...defaultValues, ...initialValues});
        }
    }, [initialValues, form]);

    const {isLoading, onSubmit} = useFormAction<WorkSpaceProfileUpdateCommand>(
        async (command): Promise<void | ResponseError> => {
            let logoPath = command.logoPath;

            if (file) {
                const uploadRes = await storageUploadAction({file, bucket: WORKSPACE_BUCKET, folder: WORKSPACE_LOGO_FOLDER});
                if (isResponseError(uploadRes)) return uploadRes;
                logoPath = (uploadRes as { path: string }).path;
            }

            return await workSpaceProfileUpdateAction({
                ...command,
                logoPath,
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
        const sizeError = validateFileSize(f, MAX_LOGO_SIZE_MB);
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
                        className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                        {previewUrl || currentLogoUrl ? (
                            <img
                                src={previewUrl ?? currentLogoUrl ?? undefined}
                                alt="โลโก้หอพัก"
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            <Building2 className="h-8 w-8 text-muted-foreground"/>
                        )}
                    </div>
                    <div className="text-center sm:text-left">
                        <p className="font-medium text-foreground">โลโก้หอพัก</p>
                        <p className="text-sm text-muted-foreground">PNG, JPG ขนาดไม่เกิน 2MB</p>
                        <div className="mt-2 flex items-center justify-center gap-2 sm:justify-start">
                            <label className="cursor-pointer">
                                <span
                                    className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-1.5 text-sm font-medium hover:bg-muted">
                                    <Upload className="h-4 w-4"/>
                                    เปลี่ยนโลโก้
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

                <FormField
                    control={form.control}
                    name="name"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ชื่อหอพัก</FormLabel>
                            <FormControl>
                                <Input placeholder="เช่น หอพักสบายดี" disabled={isLoading} {...field}/>
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />

                <FormField
                    control={form.control}
                    name="description"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>คำอธิบาย (ไม่บังคับ)</FormLabel>
                            <FormControl>
                                <Textarea placeholder="รายละเอียดสั้นๆ ของหอพักนี้" disabled={isLoading} {...field}
                                          value={field.value ?? ""}/>
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />

                <FormField
                    control={form.control}
                    name="address"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ที่อยู่</FormLabel>
                            <FormControl>
                                <Textarea placeholder="ที่อยู่หอพัก" disabled={isLoading} {...field}
                                          value={field.value ?? ""}/>
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                        control={form.control}
                        name="mobile"
                        render={({field}) => (
                            <FormItem>
                                <FormLabel>เบอร์มือถือ</FormLabel>
                                <FormControl>
                                    <Input placeholder="08xxxxxxxx" disabled={isLoading} {...field}
                                           value={field.value ?? ""}/>
                                </FormControl>
                                <FormMessage/>
                            </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="phone"
                        render={({field}) => (
                            <FormItem>
                                <FormLabel>เบอร์โทรศัพท์{" "}
                                    <span className="text-xs text-muted-foreground">(ไม่บังคับ)</span>
                                </FormLabel>
                                <FormControl>
                                    <Input placeholder="0xxxxxxxxx" disabled={isLoading} {...field}
                                           value={field.value ?? ""}/>
                                </FormControl>
                                <FormMessage/>
                            </FormItem>
                        )}
                    />
                </div>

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
