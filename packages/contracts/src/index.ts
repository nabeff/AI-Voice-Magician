import { z } from 'zod';

export const STAGE_TOPIC = 'stage';
export const AGENT_NAME = 'magician';

export const SpreadKind = z.enum(['main', 'parity', 'locate', 'check']);
export type SpreadKind = z.infer<typeof SpreadKind>;

const CardCode = z.string().min(1);
const Step = z.number().int().positive();

export const StageEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('spread'), step: Step, kind: SpreadKind, cards: z.array(CardCode) }),
  z.object({ type: z.literal('reveal'), card: CardCode, corrected: z.boolean() }),
  z.object({ type: z.literal('fail') }),
  // The magician takes a bow before leaving a show that ends without a card on screen.
  z.object({ type: z.literal('bow') }),
  // The answer the magician recorded for the spread on screen, shown to the visitor for a beat.
  z.object({ type: z.literal('heard'), step: Step, inSpread: z.boolean() }),
]);
export type StageEvent = z.infer<typeof StageEvent>;

export const AgentEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('answer'), step: Step, kind: SpreadKind, inSpread: z.boolean() }),
  z.object({ type: z.literal('reveal'), card: CardCode, corrected: z.boolean() }),
  z.object({ type: z.literal('fail') }),
  z.object({ type: z.literal('confirm'), correct: z.boolean() }),
  z.object({ type: z.literal('abandon') }),
]);
export type AgentEvent = z.infer<typeof AgentEvent>;

export const CreateShowResponse = z.object({
  showId: z.string(),
  roomName: z.string(),
  token: z.string(),
  livekitUrl: z.string(),
});
export type CreateShowResponse = z.infer<typeof CreateShowResponse>;

export const DispatchMetadata = z.object({ showId: z.string(), seed: z.number() });
export type DispatchMetadata = z.infer<typeof DispatchMetadata>;

export const Stats = z.object({
  performed: z.number(),
  revealed: z.number(),
  confirmed: z.number(),
  successRate: z.number().min(0).max(1),
});
export type Stats = z.infer<typeof Stats>;
