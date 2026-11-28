import { z } from 'zod/v4';

export const VALID_PRODUCT_IDS = [
  'tee-boxy-obsidian',
  'hoodie-heavy-concrete',
  'cargo-tactical-slate',
  'cargo-wide-olive',
  'cap-distressed-raw',
  'bag-crossbody-nylon',
] as const;

export const VALID_SIZES = ['S', 'M', 'L', 'XL'] as const;

export const aiAdvisorInputSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(
      8,
      'Describe lo que buscas con al menos 8 caracteres (ej. clima, estilo o presupuesto).'
    )
    .max(500, 'La consulta no puede superar los 500 caracteres.'),
});

export const aiRecommendationItemSchema = z.object({
  productId: z.enum(VALID_PRODUCT_IDS),
  suggestedSize: z.enum(VALID_SIZES),
  matchLabel: z.string().trim().min(2).max(60),
  reason: z.string().trim().min(8).max(260),
});

export const aiAdvisorResponseSchema = z.object({
  headline: z.string().trim().min(4).max(140),
  analysis: z.string().trim().min(12).max(700),
  overallRecommendedSize: z.enum(VALID_SIZES),
  recommendations: z.array(aiRecommendationItemSchema).min(1).max(3),
  stylingTip: z.string().trim().min(6).max(280),
});

export type ValidProductId = (typeof VALID_PRODUCT_IDS)[number];
export type AiRecommendationItem = z.infer<typeof aiRecommendationItemSchema>;
export type AiAdvisorResponse = z.infer<typeof aiAdvisorResponseSchema>;
export type AiEngineMode = 'auto' | 'mock' | 'api';
export type AiResponseSource = 'gemini' | 'mock';
export type AiErrorSimulationType = 'network' | 'invalid-json';

export type AiChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  source?: AiResponseSource;
  structured?: AiAdvisorResponse;
};
