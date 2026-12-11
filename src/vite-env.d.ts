/// <reference types="vite/client" />

/**
 * The game reads no build-time environment variables. Judging is deterministic and local, and every
 * spoken line is either a rendered file in public/assets/voice/ or browser synthesis — so there is
 * nothing here to declare, and nothing that should ever hold a credential. Provider keys belong to
 * scripts/render-voice.mjs, which runs in Node.
 */
interface ImportMetaEnv {
  readonly MODE: string
  readonly DEV: boolean
  readonly PROD: boolean
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
