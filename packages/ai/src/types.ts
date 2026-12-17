import type { z } from 'zod';
import type { providerId, Project, Room } from '@riwaq/shared';
import type { Weather } from '@riwaq/climate';
export type ProviderId = z.infer<typeof providerId>;
export type Credential = { id: ProviderId; key: string; model: string };
export type ToolCall = { id: string; name: string; input: unknown; signature?: string };
export interface ChatTurn {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: ToolCall[];
  toolCallId?: string;
  name?: string;
}
export interface ToolContext {
  home: Project;
  room: Room;
  forecast?: () => Promise<Weather>;
}
export type ToolSpec = {
  name: string;
  description: string;
  input: z.ZodType;
  run: (input: unknown, ctx: ToolContext) => Promise<unknown>;
};
export type ChatEvent =
  | { type: 'call'; call: ToolCall }
  | { type: 'delta'; text: string }
  | { type: 'usage'; input: number; output: number }
  | { type: 'tool'; name: string; result: unknown }
  | { type: 'done'; provider: ProviderId };
export type ChatArgs = {
  system: string;
  messages: ChatTurn[];
  tools: ToolSpec[];
  maxOutputTokens: number;
  signal: AbortSignal;
};
export interface ChatProvider {
  id: ProviderId;
  model: string;
  stream(args: ChatArgs): AsyncIterable<ChatEvent>;
}
