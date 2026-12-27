// Optional, so it is not in wrangler.jsonc or test/test.vars.
interface Env { DISCORD_WEBHOOK?: string }

/** One route: the texts are what the parentheses in its path matched, and ctx comes last. */
type Handler = (request: Request, env: Env, ...rest: any[]) => Response | Promise<Response>;
