import {createClient} from "@supabase/supabase-js";
import {envDto} from "@/server/share/dto/env.dto";


const supabaseClient = createClient(envDto.NEXT_PUBLIC_SUPABASE_URL, envDto.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export {supabaseClient}
