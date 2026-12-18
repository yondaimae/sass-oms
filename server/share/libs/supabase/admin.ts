import {createClient} from "@supabase/supabase-js";
import {envDto} from "@/server/share/dto/env.dto";

const supabaseAdmin = createClient(
    envDto.NEXT_PUBLIC_SUPABASE_URL,
    envDto.SUPABASE_SERVICE_ROLE_KEY,
    {
        auth: {
            persistSession: false,
            autoRefreshToken: false
        }
    }
)
export {supabaseAdmin};
