export function unzipText(buffer: Buffer): string;
export const MAX_LEGACY_ZIP_BYTES: number;
export function readResponseBytesLimited(response: Response, maxBytes?: number): Promise<Buffer>;
export function legacyText(slug: string): Promise<string>;
export function legacyTextCached(slug: string): Promise<{ text: string; cached: boolean }>;
