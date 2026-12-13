export function unzipText(buffer: Buffer): string;
export function legacyText(slug: string): Promise<string>;
export function legacyTextCached(slug: string): Promise<{ text: string; cached: boolean }>;
