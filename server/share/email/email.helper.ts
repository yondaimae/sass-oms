import {join} from "path";
import {readFileSync} from "fs";

export const getEmailTemplateHTML = () => {
    const templatePath = join(
        process.cwd(),
        "server/share/email/email-templates/template.html",
    )
    return readFileSync(templatePath, "utf-8")
}
