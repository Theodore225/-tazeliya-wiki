import {env} from 'cloudflare:workers';
import {maskApi} from '../../../../lib/mask/server';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>maskApi(request,env);
export const POST=(request:Request)=>maskApi(request,env);
