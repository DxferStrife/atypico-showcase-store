import {
  PRODUCTS_LIST,
  getStockByVariant,
} from '../data/mock-catalog';
import {
  aiAdvisorInputSchema,
  aiAdvisorResponseSchema,
} from '../schemas/ai-advisor-schema';
import type {
  AiAdvisorResponse,
  AiChatMessage,
  AiEngineMode,
  AiErrorSimulationType,
  AiRecommendationItem,
  AiResponseSource,
  ValidProductId,
} from '../schemas/ai-advisor-schema';
import type { Size } from '../types/ecommerce';

const SIZE_ORDER: Size[] = ['S', 'M', 'L', 'XL'];

function pickAvailableSize(productId: ValidProductId, preferredSize: Size): Size {
  if (getStockByVariant(productId, preferredSize) > 0) {
    return preferredSize;
  }

  const preferredIndex = SIZE_ORDER.indexOf(preferredSize);
  const candidates = [...SIZE_ORDER].sort(
    (a, b) =>
      Math.abs(SIZE_ORDER.indexOf(a) - preferredIndex) -
      Math.abs(SIZE_ORDER.indexOf(b) - preferredIndex)
  );

  for (const candidate of candidates) {
    if (getStockByVariant(productId, candidate) > 0) {
      return candidate;
    }
  }

  return preferredSize;
}

function detectPreferredSize(normalized: string): Size {
  if (/\btalla\s*xl\b|\bextra\s*grande\b|\b1\.8[4-9]\b|\b1\.9\d\b|\b18[5-9]\b/.test(normalized)) {
    return 'XL';
  }
  if (/\btalla\s*l\b|\bgrande\b|\b1\.7[7-9]\b|\b1\.8[0-3]\b|\b17[7-9]\b|\b18[0-3]\b/.test(normalized)) {
    return 'L';
  }
  if (/\btalla\s*s\b|\bpequeñ[oa]\b|\b1\.6[0-8]\b|\b16[0-8]\b|\bdelgad[oa]\b/.test(normalized)) {
    return 'S';
  }
  return 'M';
}

function detectBudget(normalized: string): number | null {
  const dollarMatch = normalized.match(/\$\s*(\d{2,3})/);
  if (dollarMatch) return Number(dollarMatch[1]);

  const wordMatch = normalized.match(
    /(?:presupuesto|menos de|hasta|tengo|maximo|máximo)\s*(?:de\s*)?(\d{2,3})/
  );
  if (wordMatch) return Number(wordMatch[1]);

  if (/econ[oó]mic|barat/.test(normalized)) return 45;
  return null;
}

function buildMockRecommendation(
  prompt: string
): AiAdvisorResponse {
  const normalized = prompt.toLowerCase();
  const preferredSize = detectPreferredSize(normalized);
  const budget = detectBudget(normalized);

  const wantsCold =
    /fr[ií]o|noche|abrig|hoodie|sudadera|invierno|440|capucha|lluvia/.test(
      normalized
    );
  const wantsWarm =
    /calor|fresco|d[ií]a|camiseta|tee|boxy|verano|liger|280/.test(normalized);
  const wantsCargo =
    /cargo|pantal[oó]n|bolsillo|ripstop|gabardina|ancho|baggy|oliva|verde|pizarra/.test(
      normalized
    );
  const wantsOlive = /oliva|verde|vintage|baggy/.test(normalized);
  const wantsCap = /gorra|sol|cabeza|visera|cap/.test(normalized);
  const wantsBag = /bolso|bandolera|crossbody|llaves|mochila|viaje/.test(
    normalized
  );

  const picks: Array<{
    id: ValidProductId;
    matchLabel: string;
    reason: string;
  }> = [];

  if (wantsCold) {
    picks.push({
      id: 'hoodie-heavy-concrete',
      matchLabel: 'Capa térmica principal',
      reason:
        'French Terry de 440 GSM con capucha doble autoportante ideal para noches frescas sin perder caída oversize.',
    });
  } else if (wantsWarm || !wantsCargo) {
    picks.push({
      id: 'tee-boxy-obsidian',
      matchLabel: 'Base boxy 280 GSM',
      reason:
        'Algodón peinado 280 GSM de hombro caído que mantiene estructura rígida y frescura en uso diario.',
    });
  }

  if (wantsCargo || (!wantsCap && !wantsBag && (!budget || budget >= 90))) {
    if (wantsOlive) {
      picks.push({
        id: 'cargo-wide-olive',
        matchLabel: 'Inferior baggy fit',
        reason:
          'Gabardina lavada de caída amplia que equilibra el volumen superior y aporta contraste mineral.',
      });
    } else {
      picks.push({
        id: 'cargo-tactical-slate',
        matchLabel: 'Inferior utilitario 310 GSM',
        reason:
          'Twill ripstop antidesgarro con 6 bolsillos funcionales y tensor en bajos para silueta urbana limpia.',
      });
    }
  }

  if (wantsBag || picks.length < 2) {
    picks.push({
      id: 'bag-crossbody-nylon',
      matchLabel: 'Complemento utility',
      reason:
        'Nylon balístico 600D repelente al agua para llevar esenciales diarios con cierre sellado.',
    });
  }

  if (wantsCap) {
    picks.push({
      id: 'cap-distressed-raw',
      matchLabel: 'Remate superior 12 oz',
      reason:
        'Lona lavada de 6 paneles que completa el conjunto urbano y protege del sol con ajuste metálico.',
    });
  }

  // Filtrar según presupuesto si el usuario indicó uno
  const priceMap = new Map(PRODUCTS_LIST.map((p) => [p.id, p.price]));
  let selectedPicks = picks;

  if (budget !== null) {
    const withinBudget: typeof picks = [];
    let runningTotal = 0;

    for (const candidate of picks) {
      const itemPrice = priceMap.get(candidate.id) ?? 0;
      if (runningTotal + itemPrice <= budget) {
        withinBudget.push(candidate);
        runningTotal += itemPrice;
      }
    }

    if (withinBudget.length === 0) {
      const affordable = [...PRODUCTS_LIST]
        .filter((p) => p.price <= budget)
        .sort((a, b) => b.price - a.price)[0];

      if (affordable) {
        withinBudget.push({
          id: affordable.id as ValidProductId,
          matchLabel: 'Mejor ajuste al presupuesto',
          reason: `Se ajusta exactamente dentro de tu límite de $${budget} conservando confección heavyweight de estudio.`,
        });
      } else {
        withinBudget.push({
          id: 'cap-distressed-raw',
          matchLabel: 'Opción más accesible ($24.00)',
          reason: `Es la pieza de menor valor del catálogo ($24.00) para acercarse lo máximo posible a tu presupuesto.`,
        });
      }
    }

    selectedPicks = withinBudget;
  }

  const uniquePicks = selectedPicks.filter(
    (item, idx, arr) => arr.findIndex((other) => other.id === item.id) === idx
  );
  const finalPicks = uniquePicks.slice(0, 3);

  const recommendations: AiRecommendationItem[] = finalPicks.map((item) => {
    const size = pickAvailableSize(item.id, preferredSize);
    return {
      productId: item.id,
      suggestedSize: size,
      matchLabel: item.matchLabel,
      reason: item.reason,
    };
  });

  const totalCost = recommendations.reduce(
    (sum, rec) => sum + (priceMap.get(rec.productId) ?? 0),
    0
  );

  const headline = wantsCold
    ? 'Cápsula Térmica Nocturna // Heavyweight 440 GSM'
    : wantsWarm
      ? 'Set Boxy Diario // Frescura Estructurada'
      : 'Curaduría Urbana Atypico // Fit & Proporción';

  const budgetNote =
    budget !== null
      ? ` El conjunto suma $${totalCost.toFixed(2)}, respetando tu referencia de $${budget}.`
      : ` El total estimado de esta selección es $${totalCost.toFixed(2)}.`;

  const analysis = `¡Buena elección! Revisando lo que me pides ("${prompt.trim()}") y nuestro stock en vivo, te recomiendo armar tu look sobre talla ${preferredSize} con tejidos de alto gramaje.${budgetNote}`;

  const stylingTip = wantsCold
    ? 'Combina el hoodie de 440 GSM sobre una base ligera y ajusta el cordón de los bajos sobre sneakers robustos.'
    : 'Lleva el corte boxy por fuera con el cargo en proporción relajada; lava en frío al revés para preservar el gramaje.';

  return {
    headline,
    analysis,
    overallRecommendedSize: preferredSize,
    recommendations,
    stylingTip,
  };
}

export function validateAdvisorInput(prompt: string): {
  ok: boolean;
  prompt?: string;
  error?: string;
} {
  const result = aiAdvisorInputSchema.safeParse({ prompt });
  if (!result.success) {
    return {
      ok: false,
      error:
        result.error.issues[0]?.message ??
        'Revisa el texto ingresado antes de consultar al asesor IA.',
    };
  }
  return { ok: true, prompt: result.data.prompt };
}

function getConfiguredApiBase(): string {
  const envUrl = import.meta.env.VITE_AI_API_URL;
  return typeof envUrl === 'string' ? envUrl.trim().replace(/\/$/, '') : '';
}

function isLocalHostname(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );
}

export async function requestStylistAdvice(params: {
  prompt: string;
  mode: AiEngineMode;
  history: AiChatMessage[];
  simulateError?: AiErrorSimulationType;
}): Promise<{ source: AiResponseSource; response: AiAdvisorResponse }> {
  const validatedInput = validateAdvisorInput(params.prompt);
  if (!validatedInput.ok || !validatedInput.prompt) {
    throw new Error(validatedInput.error ?? 'Consulta inválida.');
  }

  // Demostración explícita de fallo controlado y validación estricta de salida
  if (params.simulateError === 'invalid-json') {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const malformedPayload: unknown = {
      headline: '',
      analysis: 'corto',
      recommendations: [{ productId: 'prenda-inexistente', suggestedSize: 'XXL' }],
    };
    const schemaCheck = aiAdvisorResponseSchema.safeParse(malformedPayload);
    if (!schemaCheck.success) {
      throw new Error(
        'Respuesta de IA rechazada por validación de esquema (Zod): estructura JSON o IDs de producto inválidos.'
      );
    }
  }

  if (params.simulateError === 'network') {
    await new Promise((resolve) => setTimeout(resolve, 350));
    throw new Error(
      'No se pudo establecer conexión con el servicio de IA (timeout o caída simulada del proveedor).'
    );
  }

  const apiBase = getConfiguredApiBase();
  const canTryApi =
    params.mode === 'api' ||
    (params.mode === 'auto' && (isLocalHostname() || Boolean(apiBase)));

  if (canTryApi && params.mode !== 'mock') {
    try {
      const endpoint = `${apiBase}/api/ai-stylist`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: validatedInput.prompt,
          history: params.history.slice(-4).map((msg) => ({
            role: msg.role,
            text: msg.text,
          })),
        }),
        signal: AbortSignal.timeout(15000),
      });

      const payload = (await response.json()) as {
        data?: unknown;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          payload?.error || `El servicio de IA respondió con estado ${response.status}.`
        );
      }

      const parsed = aiAdvisorResponseSchema.safeParse(payload?.data);
      if (!parsed.success) {
        throw new Error(
          'El backend devolvió una respuesta fuera del esquema esperado.'
        );
      }

      return { source: 'gemini', response: parsed.data };
    } catch (err) {
      if (params.mode === 'api') {
        throw err instanceof Error
          ? err
          : new Error('Error al consultar la API de Google AI Studio.');
      }
      // En modo 'auto', si no hay backend encendido o falta API Key local, continúa limpiamente al motor Mock
    }
  }

  await new Promise((resolve) => setTimeout(resolve, 520));
  const mockData = buildMockRecommendation(validatedInput.prompt);
  const validatedMock = aiAdvisorResponseSchema.safeParse(mockData);

  if (!validatedMock.success) {
    throw new Error(
      'Error interno al validar la recomendación estructurada generada.'
    );
  }

  return { source: 'mock', response: validatedMock.data };
}
