import type { IncomingMessage, ServerResponse } from 'node:http';

export interface MediaRange { start: number; end: number }
export function parseMediaRange(header: string | undefined, size: number): MediaRange | null | undefined;
export function serveMp4(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  baseHeaders?: Record<string, string>,
): void;
