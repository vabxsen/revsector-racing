/// <reference types="vite/client" />
/** True only in dev and in `--mode test` builds. Release builds drop every guarded branch. */
declare const __HOOKS__: boolean;
/** False in `--mode share` builds, which hold only the cars that may be passed on. */
declare const __ALL_CARS__: boolean;
declare const __VERSION__: string;
