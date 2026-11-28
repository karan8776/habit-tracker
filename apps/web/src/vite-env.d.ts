/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Full API base URL, e.g. https://api.example.com/api/v1. Defaults to same-origin /api/v1. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
