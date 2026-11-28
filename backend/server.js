import 'dotenv/config';
import cors from 'cors';
import express from 'express';

const app = express();

const allowedOrigins = (
  process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173'
)
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origen no permitido por política CORS.'));
    },
  })
);
app.use(express.json({ limit: '20kb' }));

const CATALOG_SUMMARY = [
  {
    id: 'tee-boxy-obsidian',
    name: 'Camiseta Boxy Fit Obsidian 280g',
    category: 'Camisetas Oversize',
    price: 34,
    fit: 'Boxy Fit · Hombro caído · 280 GSM',
    stock: { S: 3, M: 5, L: 2, XL: 0 },
  },
  {
    id: 'hoodie-heavy-concrete',
    name: 'Hoodie Heavyweight Concrete',
    category: 'Camisetas Oversize',
    price: 68,
    fit: 'Oversize Estructurado · French Terry 440 GSM',
    stock: { S: 0, M: 4, L: 3, XL: 1 },
  },
  {
    id: 'cargo-tactical-slate',
    name: 'Pantalón Cargo Tactical Slate',
    category: 'Pantalones Cargo',
    price: 58,
    fit: 'Relaxed Wide Leg · Ripstop 310 GSM',
    stock: { S: 2, M: 6, L: 4, XL: 2 },
  },
  {
    id: 'cargo-wide-olive',
    name: 'Pantalón Cargo Wide Olive',
    category: 'Pantalones Cargo',
    price: 62,
    fit: 'Baggy Urbano · Gabardina Lavada',
    stock: { S: 1, M: 0, L: 5, XL: 3 },
  },
  {
    id: 'cap-distressed-raw',
    name: 'Gorra Distressed Studio 01',
    category: 'Accesorios',
    price: 24,
    fit: '6 Paneles · Lona 12 oz',
    stock: { S: 4, M: 8, L: 2, XL: 0 },
  },
  {
    id: 'bag-crossbody-nylon',
    name: 'Bolso Crossbody Utility Ripstop',
    category: 'Accesorios',
    price: 39,
    fit: 'Correa ajustable · Nylon Balístico 600D',
    stock: { S: 2, M: 5, L: 3, XL: 1 },
  },
];

const VALID_IDS = new Set(CATALOG_SUMMARY.map((item) => item.id));
const VALID_SIZES = new Set(['S', 'M', 'L', 'XL']);

function buildStylistPrompt(userPrompt, history = []) {
  const recentContext = Array.isArray(history)
    ? history
        .slice(-4)
        .map((entry) => `${entry.role}: ${String(entry.text || '').slice(0, 180)}`)
        .join('\n')
    : '';

  return `Eres Picow, el asistente y estilista conversacional de IA de Atypico Studio (streetwear brutalista de alto gramaje). Habla en primera persona de forma cercana, experta y concisa.
Catálogo disponible en JSON:
${JSON.stringify(CATALOG_SUMMARY)}

${recentContext ? `Contexto reciente de la conversación:\n${recentContext}\n` : ''}
Consulta actual del cliente: "${userPrompt}"

Reglas obligatorias:
1. Recomienda únicamente IDs existentes del catálogo (${Array.from(VALID_IDS).join(', ')}).
2. Prioriza tallas con stock mayor a 0 para cada prenda sugerida.
3. Responde ÚNICAMENTE con JSON válido usando exactamente estas propiedades:
{
  "headline": "Título breve del outfit o recomendación (máx 100 caracteres)",
  "analysis": "Explicación clara y técnica en español de 2-3 oraciones justificando la elección según clima, fit, gramaje y presupuesto",
  "overallRecommendedSize": "S" | "M" | "L" | "XL",
  "recommendations": [
    {
      "productId": "uno de los IDs válidos del catálogo",
      "suggestedSize": "S" | "M" | "L" | "XL",
      "matchLabel": "Ej. Pieza principal / Capa base / Complemento",
      "reason": "Razón concreta de por qué encaja con la consulta (máx 200 caracteres)"
    }
  ],
  "stylingTip": "Consejo práctico de combinación o cuidado de la prenda"
}
Incluye entre 1 y 3 elementos en "recommendations".`;
}

function validateServerPayload(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    throw new Error('La respuesta de IA no es un objeto JSON válido.');
  }
  if (
    typeof candidate.headline !== 'string' ||
    candidate.headline.trim().length < 4 ||
    typeof candidate.analysis !== 'string' ||
    candidate.analysis.trim().length < 12 ||
    !VALID_SIZES.has(candidate.overallRecommendedSize) ||
    typeof candidate.stylingTip !== 'string' ||
    candidate.stylingTip.trim().length < 6 ||
    !Array.isArray(candidate.recommendations) ||
    candidate.recommendations.length < 1 ||
    candidate.recommendations.length > 3
  ) {
    throw new Error('La respuesta de IA no cumple con la estructura requerida.');
  }

  const normalizedRecommendations = candidate.recommendations.map((rec) => {
    if (
      !rec ||
      !VALID_IDS.has(rec.productId) ||
      !VALID_SIZES.has(rec.suggestedSize) ||
      typeof rec.matchLabel !== 'string' ||
      rec.matchLabel.trim().length < 2 ||
      typeof rec.reason !== 'string' ||
      rec.reason.trim().length < 8
    ) {
      throw new Error('Una recomendación devuelta por la IA contiene datos inválidos.');
    }
    return {
      productId: rec.productId,
      suggestedSize: rec.suggestedSize,
      matchLabel: rec.matchLabel.trim(),
      reason: rec.reason.trim(),
    };
  });

  return {
    headline: candidate.headline.trim(),
    analysis: candidate.analysis.trim(),
    overallRecommendedSize: candidate.overallRecommendedSize,
    recommendations: normalizedRecommendations,
    stylingTip: candidate.stylingTip.trim(),
  };
}

app.get('/api/health', (_req, res) => {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const hasApiKey = Boolean(apiKey && apiKey !== 'REEMPLAZA_CON_TU_API_KEY');
  res.json({
    ok: true,
    hasApiKey,
    model: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
  });
});

app.post('/api/ai-stylist', async (req, res) => {
  const prompt =
    typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';

  if (prompt.length < 8 || prompt.length > 500) {
    return res
      .status(400)
      .json({ error: 'La consulta debe tener entre 8 y 500 caracteres.' });
  }

  if (req.body?.simulateError === true) {
    return res.status(502).json({
      error:
        'Fallo simulado del servicio de IA para demostración de error controlado.',
    });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'REEMPLAZA_CON_TU_API_KEY') {
    return res.status(503).json({
      code: 'MISSING_API_KEY',
      error:
        'GEMINI_API_KEY no configurada en backend/.env. Configúrala para usar Google AI Studio en vivo.',
    });
  }

  try {
    const model = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: buildStylistPrompt(prompt, req.body?.history) },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.35,
          },
        }),
        signal: AbortSignal.timeout(30000),
      }
    );

    const payload = await response.json();
    if (!response.ok) {
      return res.status(502).json({
        error: `Google AI Studio rechazó la solicitud (${response.status}).`,
        detail: payload?.error?.message,
      });
    }

    const rawText =
      payload?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || '')
        .join('') || '';

    if (!rawText) {
      return res
        .status(502)
        .json({ error: 'Google AI Studio devolvió una respuesta vacía.' });
    }

    const parsed = JSON.parse(rawText);
    const validated = validateServerPayload(parsed);

    return res.json({
      source: 'gemini',
      model,
      data: validated,
    });
  } catch (error) {
    console.error('[AI Backend Error]', error);
    const causeDetail =
      error && typeof error === 'object' && 'cause' in error && error.cause
        ? ` (${error.cause.code || error.cause.message || String(error.cause)})`
        : '';
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    return res.status(502).json({
      error: isTimeout
        ? 'Google AI Studio tardó demasiado en responder.'
        : `${error instanceof Error ? error.message : 'No se pudo contactar a Google AI Studio.'}${causeDetail}`,
    });
  }
});

const port = Number(process.env.PORT || 3001);
app.listen(port, () => {
  console.log(`Atypico Studio AI Backend listo en http://localhost:${port}`);
});
