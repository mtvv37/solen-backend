export function normalizeAppUrl(input: string): string;
export const REQUIRED: Array<[string, (text: string) => boolean]>;
export function configureToml(text: string, opts?: { url?: string; clientId?: string }): { text: string; missing: string[] };
