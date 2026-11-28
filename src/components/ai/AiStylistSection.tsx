import { useEffect, useRef } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { PRODUCTS_LIST, getStockByVariant } from '../../data/mock-catalog';
import type { AiEngineMode } from '../../schemas/ai-advisor-schema';
import { useAiAdvisorStore } from '../../stores/use-ai-advisor-store';
import { formatCurrency, useCartStore } from '../../stores/use-cart-store';

const CONVERSATION_STARTERS: Array<{ label: string; prompt: string }> = [
  {
    label: 'NOCHE FRÍA · $130',
    prompt:
      'Busco un outfit urbano oscuro para noche fría, mido 1.78m y tengo $130',
  },
  {
    label: 'BOXY & FRESCO',
    prompt:
      'Quiero una camiseta oversize fresca y una gorra por menos de $65',
  },
  {
    label: 'UTILITARIO CARGO',
    prompt:
      'Recomiéndame un pantalón cargo resistente con bolso cruzado en talla M',
  },
  {
    label: 'DETALLE ACCESIBLE',
    prompt:
      '¿Qué prenda o accesorio me recomiendas con presupuesto máximo de $40?',
  },
];

const ENGINE_OPTIONS: Array<{ value: AiEngineMode; label: string }> = [
  { value: 'auto', label: 'Automático (Gemini + Mock)' },
  { value: 'mock', label: 'Simulador Mock' },
  { value: 'api', label: 'Solo API Gemini' },
];

export function AiStylistSection() {
  const messages = useAiAdvisorStore((s) => s.messages);
  const draftPrompt = useAiAdvisorStore((s) => s.draftPrompt);
  const engineMode = useAiAdvisorStore((s) => s.engineMode);
  const isLoading = useAiAdvisorStore((s) => s.isLoading);
  const errorMessage = useAiAdvisorStore((s) => s.errorMessage);
  const inputValidationError = useAiAdvisorStore(
    (s) => s.inputValidationError
  );
  const lastFailedPrompt = useAiAdvisorStore((s) => s.lastFailedPrompt);
  const setDraftPrompt = useAiAdvisorStore((s) => s.setDraftPrompt);
  const setEngineMode = useAiAdvisorStore((s) => s.setEngineMode);
  const clearError = useAiAdvisorStore((s) => s.clearError);
  const resetConversation = useAiAdvisorStore((s) => s.resetConversation);
  const sendPrompt = useAiAdvisorStore((s) => s.sendPrompt);

  const addItem = useCartStore((s) => s.addItem);
  const showToast = useCartStore((s) => s.showToast);

  const threadRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const hasInteractedRef = useRef(false);
  const wasLoadingRef = useRef(false);

  // Auto-ajuste de altura del textarea
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draftPrompt]);

  // Auto-scroll inteligente hacia los mensajes nuevos solo tras interacción del usuario
  useEffect(() => {
    if (!hasInteractedRef.current) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior: ScrollBehavior = prefersReducedMotion ? 'auto' : 'smooth';

    const frameId = window.requestAnimationFrame(() => {
      if (threadRef.current) {
        threadRef.current.scrollTo({
          top: threadRef.current.scrollHeight,
          behavior,
        });
      }
      composerRef.current?.scrollIntoView({
        behavior,
        block: 'nearest',
      });
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [messages.length, isLoading, errorMessage]);

  // Devolver foco al compositor cuando Picow termina de responder
  useEffect(() => {
    if (wasLoadingRef.current && !isLoading && hasInteractedRef.current) {
      inputRef.current?.focus({ preventScroll: true });
    }
    wasLoadingRef.current = isLoading;
  }, [isLoading]);

  const triggerSend = (promptOverride?: string) => {
    hasInteractedRef.current = true;
    void sendPrompt(promptOverride);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    triggerSend();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      if (!isLoading) {
        triggerSend();
      }
    }
  };

  return (
    <section
      id="asesor-ia"
      className="aty-ai-advisor"
      aria-labelledby="ai-advisor-title"
    >
      <div className="aty-ai-advisor__head">
        <div>
          <span className="aty-hero__eyebrow">
            ATYPICO AI // ASISTENTE DE ESTILO PERSONAL
          </span>
          <h2 id="ai-advisor-title" className="aty-ai-advisor__title">
            Habla con Picow.
          </h2>
          <p className="aty-ai-advisor__lead">
            Tu estilista IA con acceso al inventario en tiempo real. Pídele
            prendas, combinaciones o tu talla ideal; tu charla se mantiene activa
            mientras recorres la tienda.
          </p>
        </div>

        <div className="aty-ai-advisor__controls">
          <label className="aty-ai-mode">
            <span className="aty-ai-mode__label">Motor IA</span>
            <select
              value={engineMode}
              onChange={(e) => setEngineMode(e.target.value as AiEngineMode)}
              disabled={isLoading}
              aria-label="Seleccionar motor de inteligencia artificial"
            >
              {ENGINE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          {(messages.length > 0 || Boolean(errorMessage)) && (
            <button
              type="button"
              className="aty-btn aty-btn--outline aty-btn--sm"
              onClick={() => {
                hasInteractedRef.current = false;
                resetConversation();
                inputRef.current?.focus({ preventScroll: true });
              }}
              disabled={isLoading}
            >
              Nueva conversación
            </button>
          )}
        </div>
      </div>

      {/* Hilo conversacional */}
      <div
        ref={threadRef}
        className="aty-ai-thread"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-busy={isLoading}
        aria-label="Historial de conversación con Picow"
      >
        {messages.length === 0 && !isLoading && !errorMessage ? (
          <div className="aty-picow-empty">
            <div className="aty-picow-empty__badge">
              <span className="aty-picow-avatar" aria-hidden="true">
                P
              </span>
              <span>Picow · En línea</span>
            </div>

            <h3 className="aty-picow-empty__title">
              Hola, soy Picow. ¿Qué buscamos hoy?
            </h3>
            <p className="aty-picow-empty__desc">
              Dime qué prenda tienes en mente, cómo está el clima, cuánto mides
              o tu presupuesto, y te mostraré opciones listas para ver y comprar.
            </p>

            <div
              className="aty-picow-starters"
              aria-label="Ideas rápidas para preguntarle a Picow"
            >
              {CONVERSATION_STARTERS.map((starter) => (
                <button
                  key={starter.label}
                  type="button"
                  className="aty-picow-starter-card"
                  disabled={isLoading}
                  onClick={() => triggerSend(starter.prompt)}
                >
                  <span className="aty-picow-starter-card__tag">
                    {starter.label}
                  </span>
                  <span className="aty-picow-starter-card__prompt">
                    “{starter.prompt}”
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="aty-ai-row aty-ai-row--user">
                    <article className="aty-ai-msg aty-ai-msg--user">
                      <div className="aty-ai-msg__meta">
                        <span>TÚ</span>
                        <span>{msg.createdAt}</span>
                      </div>
                      <p className="aty-ai-msg__text">{msg.text}</p>
                    </article>
                  </div>
                );
              }

              const data = msg.structured;

              return (
                <div key={msg.id} className="aty-ai-row aty-ai-row--assistant">
                  <span
                    className="aty-picow-avatar aty-picow-avatar--msg"
                    aria-hidden="true"
                  >
                    P
                  </span>
                  <article className="aty-ai-msg aty-ai-msg--assistant">
                    <div className="aty-ai-msg__meta">
                      <strong className="aty-picow-name">PICOW</strong>
                      <span className="aty-ai-source-pill">
                        {msg.source === 'gemini'
                          ? 'Gemini AI'
                          : 'Catálogo Activo'}
                      </span>
                      {data && (
                        <span className="aty-ai-size-pill">
                          Talla sugerida: {data.overallRecommendedSize}
                        </span>
                      )}
                      <span>{msg.createdAt}</span>
                    </div>

                    {data ? (
                      <div className="aty-ai-structured">
                        <h3 className="aty-ai-structured__headline">
                          {data.headline}
                        </h3>
                        <p className="aty-ai-msg__text">{data.analysis}</p>

                        <div className="aty-ai-cards">
                          {data.recommendations.map((rec) => {
                            const product = PRODUCTS_LIST.find(
                              (item) => item.id === rec.productId
                            );
                            if (!product) return null;

                            const stock = getStockByVariant(
                              product.id,
                              rec.suggestedSize
                            );

                            return (
                              <div
                                key={`${msg.id}-${rec.productId}`}
                                className="aty-ai-mini-card"
                              >
                                <Link
                                  to={`/producto/${product.id}`}
                                  className="aty-ai-mini-card__media"
                                  aria-label={`Ver detalles de ${product.name}`}
                                >
                                  <img
                                    src={product.gallery[0]}
                                    alt={product.name}
                                  />
                                </Link>

                                <div className="aty-ai-mini-card__body">
                                  <div className="aty-ai-mini-card__top">
                                    <span className="aty-ai-mini-card__tag">
                                      {rec.matchLabel}
                                    </span>
                                    <span className="aty-tabular aty-ai-mini-card__price">
                                      {formatCurrency(product.price)}
                                    </span>
                                  </div>

                                  <Link
                                    to={`/producto/${product.id}`}
                                    className="aty-ai-mini-card__title"
                                  >
                                    {product.name}
                                  </Link>

                                  <p className="aty-ai-mini-card__reason">
                                    {rec.reason}
                                  </p>

                                  <div className="aty-ai-mini-card__meta">
                                    <span className="aty-badge-accent">
                                      Talla {rec.suggestedSize} ·{' '}
                                      {stock > 0
                                        ? `${stock} disp.`
                                        : 'Sin stock en esta talla'}
                                    </span>
                                  </div>

                                  <div className="aty-ai-mini-card__actions">
                                    <Link
                                      to={`/producto/${product.id}`}
                                      className="aty-btn aty-btn--primary aty-btn--sm"
                                    >
                                      Ver y comprar →
                                    </Link>
                                    <button
                                      type="button"
                                      className="aty-btn aty-btn--outline aty-btn--sm"
                                      disabled={stock <= 0}
                                      onClick={() => {
                                        const res = addItem(
                                          product,
                                          rec.suggestedSize,
                                          product.defaultColor,
                                          1
                                        );
                                        if (!res.ok && res.reason) {
                                          showToast(res.reason);
                                        }
                                      }}
                                    >
                                      + Bolsa ({rec.suggestedSize})
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="aty-ai-tip">
                          <strong>TIP DE PICOW:</strong> {data.stylingTip}
                        </div>
                      </div>
                    ) : (
                      <p className="aty-ai-msg__text">{msg.text}</p>
                    )}
                  </article>
                </div>
              );
            })}

            {isLoading && (
              <div
                className="aty-ai-row aty-ai-row--assistant"
                role="status"
                aria-label="Picow está preparando una recomendación"
              >
                <span
                  className="aty-picow-avatar aty-picow-avatar--msg"
                  aria-hidden="true"
                >
                  P
                </span>
                <div className="aty-ai-typing">
                  <div className="aty-ai-typing__dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                  <span>
                    Picow está buscando las mejores prendas y tallas disponibles...
                  </span>
                </div>
              </div>
            )}

            {errorMessage && (
              <div className="aty-ai-error" role="alert">
                <div>
                  <strong>Picow no pudo completar tu consulta</strong>
                  <p>{errorMessage}</p>
                </div>
                <div className="aty-ai-error__actions">
                  {lastFailedPrompt && (
                    <button
                      type="button"
                      className="aty-btn aty-btn--outline aty-btn--sm"
                      onClick={() => {
                        hasInteractedRef.current = true;
                        void sendPrompt(lastFailedPrompt, { isRetry: true });
                      }}
                    >
                      Reintentar consulta
                    </button>
                  )}
                  <button
                    type="button"
                    className="aty-btn aty-btn--ghost aty-btn--sm"
                    onClick={clearError}
                  >
                    Ocultar
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Compositor estilo chat IA */}
      <form
        ref={composerRef}
        className="aty-ai-composer"
        onSubmit={handleSubmit}
      >
        <label htmlFor="ai-advisor-input" className="aty-sr-only">
          Escribe tu consulta para Picow
        </label>
        <textarea
          ref={inputRef}
          id="ai-advisor-input"
          className="aty-ai-composer__input"
          rows={1}
          maxLength={500}
          placeholder="Escríbele a Picow... ej. Quiero una camiseta oversize negra en talla L"
          value={draftPrompt}
          onChange={(e) => setDraftPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isLoading}
          aria-invalid={Boolean(inputValidationError)}
          aria-describedby={
            inputValidationError
              ? 'picow-input-error picow-composer-hint'
              : 'picow-composer-hint'
          }
        />

        {inputValidationError && (
          <p id="picow-input-error" className="aty-ai-composer__err" role="alert">
            {inputValidationError}
          </p>
        )}

        <div className="aty-ai-composer__footer">
          <span id="picow-composer-hint" className="aty-ai-composer__hint">
            <kbd>Enter</kbd> para enviar · <kbd>Shift + Enter</kbd> nueva línea ·{' '}
            <span className="aty-tabular">{draftPrompt.trim().length}/500</span>
          </span>

          <div className="aty-ai-form__buttons">
            <button
              type="button"
              className="aty-btn aty-btn--outline aty-btn--sm"
              disabled={isLoading}
              onClick={() => {
                hasInteractedRef.current = true;
                void sendPrompt(
                  draftPrompt.trim().length >= 8
                    ? draftPrompt
                    : 'Recomiéndame un outfit urbano para probar validación',
                  { simulateError: 'invalid-json' }
                );
              }}
              title="Prueba el manejo controlado de fallos cuando la IA responde un formato inválido"
            >
              Simular error controlado
            </button>
            <button
              type="submit"
              className="aty-btn aty-btn--primary"
              disabled={isLoading || draftPrompt.trim().length === 0}
            >
              {isLoading ? 'Pensando...' : 'Enviar a Picow ↵'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
