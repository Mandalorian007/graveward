# Dev scenes

Each lane may add `scenes/dev/<name>.ts` with `export default function (ctx: GwCtx): Scene<unknown, Frame, Camera>`.
In the dev server, `?scene=<name>` opens it. Nothing registers it, and it never ships, because production builds skip the glob.
The file belongs to the lane that adds it.
