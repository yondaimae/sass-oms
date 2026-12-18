import {Loader2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {useFormAction} from "@/hooks/useFormAction";
import {ResponseError} from "@/server/share/dto/share.dto";
import {
    WorkSpaceManageCreateCommand,
    WorkSpaceManageCreateSchema,
    WorkSpaceManageUpdateCommand,
    WorkSpaceManageUpdateSchema,
} from "@/server/tenant/applications/dto/workSpaceManage.dto";
import {workspaceCreateAction} from "@/server/tenant/infrastructure/actions/workspaceCreate.action";
import {workspaceUpdateAction} from "@/server/tenant/infrastructure/actions/workspaceUpdate.action";

export interface WorkSpaceManageFormProps {
    mode: "add" | "edit";
    onSuccess: () => void;
    defaultValues?: { id?: string; name: string; description?: string | null };
}

export default function WorkSpaceManageForm({mode, onSuccess, defaultValues}: WorkSpaceManageFormProps) {
    const form = useForm<WorkSpaceManageCreateCommand | WorkSpaceManageUpdateCommand>({
        resolver: zodResolver(mode === "add" ? WorkSpaceManageCreateSchema : WorkSpaceManageUpdateSchema),
        defaultValues: {
            id: defaultValues?.id,
            name: defaultValues?.name ?? "",
            description: defaultValues?.description ?? "",
        },
    });
    const {isLoading, onSubmit} = useFormAction<WorkSpaceManageCreateCommand | WorkSpaceManageUpdateCommand>(
        async (command): Promise<{ id: string } | void | ResponseError> => {
            return mode === "add"
                ? await workspaceCreateAction(command as WorkSpaceManageCreateCommand)
                : await workspaceUpdateAction(command as WorkSpaceManageUpdateCommand);
        },
        () => {
            form.reset();
            onSuccess();
        },
        t(MessageKeyMap.success.save),
    );

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                    control={form.control}
                    name="name"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ชื่อพื้นที่ทำงาน</FormLabel>
                            <FormControl>
                                <Input
                                    type="text"
                                    placeholder="เช่น หอพักสาขา 2"
                                    disabled={isLoading}
                                    aria-describedby="name-error"
                                    {...field}
                                />
                            </FormControl>
                            <FormMessage id="name-error"/>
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
                                <Textarea
                                    placeholder="รายละเอียดสั้นๆ ของพื้นที่ทำงานนี้"
                                    disabled={isLoading}
                                    {...field}
                                    value={field.value ?? ""}
                                />
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />
                <Button type="submit" className="w-full" disabled={isLoading}>
                    {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                    {mode === "add" ? "สร้างพื้นที่ทำงาน" : "บันทึกการแก้ไข"}
                </Button>
            </form>
        </Form>
    );
}
