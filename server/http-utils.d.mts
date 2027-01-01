export const APP_VERSION: string;
export const MIME_TYPES: Record<string, string>;
export const COMPRESSIBLE_EXTS: Set<string>;
export function contentTypeFor(filePath: string): string;
export function isCompressibleType(contentType: string): boolean;
export function cacheControlFor(relativePath: string): string;
export function safeProxyTarget(
  pathname: string,
  search: string,
  prefix: string,
  baseOrigin: string,
): string | null;
export function decodePathname(rawPathname: string): string | null;
export function isAllowedExternalUrl(rawUrl: string): boolean;
export function isAppOriginUrl(rawUrl: string, appOrigin: string): boolean;
export interface NavigationGuards {
  handleWindowOpen(details: { url: string }): { action: 'deny' };
  handleNavigation(event: { preventDefault(): void }, url: string): void;
}
export function createNavigationGuards(
  appOrigin: string,
  openExternal: (url: string) => unknown,
): NavigationGuards;
export interface ListenableServer {
  listening?: boolean;
  once(event: 'listening' | 'error', listener: (...args: unknown[]) => void): unknown;
  removeListener(event: 'listening' | 'error', listener: (...args: unknown[]) => void): unknown;
}
export function waitForServerListening(server: ListenableServer | null | undefined): Promise<void>;
export const CSP_POLICY: string;
export function isTruthyEnvFlag(value: unknown): boolean;
export function buildSecurityHeaders(env?: Record<string, string | undefined>): Record<string, string>;
export interface GzipCache {
  get(key: string, version: string): Buffer | null;
  set(key: string, version: string, buffer: Buffer): void;
  size(): number;
}
export function createGzipCache(maxEntries?: number, maxBytes?: number): GzipCache;
