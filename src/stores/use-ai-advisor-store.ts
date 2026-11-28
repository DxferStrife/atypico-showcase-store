import { create } from 'zustand';
import type {
  AiChatMessage,
  AiEngineMode,
  AiErrorSimulationType,
} from '../schemas/ai-advisor-schema';
import {
  requestStylistAdvice,
  validateAdvisorInput,
} from '../services/ai-advisor-service';

const STORAGE_KEY = 'atypico_picow_chat_v2';

type PersistedAdvisorState = {
  messages: AiChatMessage[];
  draftPrompt: string;
  engineMode: AiEngineMode;
};

function getInitialEngineMode(): AiEngineMode {
  const envMode = import.meta.env.VITE_AI_MODE;
  if (envMode === 'mock' || envMode === 'api' || envMode === 'auto') {
    return envMode;
  }
  return 'auto';
}

function loadPersistedState(): PersistedAdvisorState {
  const defaultState: PersistedAdvisorState = {
    messages: [],
    draftPrompt: '',
    engineMode: getInitialEngineMode(),
  };

  if (typeof window === 'undefined') return defaultState;

  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<PersistedAdvisorState>;
    const validMessages = Array.isArray(parsed.messages)
      ? parsed.messages
      : defaultState.messages;
    const validMode: AiEngineMode =
      parsed.engineMode === 'auto' ||
      parsed.engineMode === 'mock' ||
      parsed.engineMode === 'api'
        ? parsed.engineMode
        : defaultState.engineMode;

    return {
      messages: validMessages,
      draftPrompt:
        typeof parsed.draftPrompt === 'string' ? parsed.draftPrompt : '',
      engineMode: validMode,
    };
  } catch {
    return defaultState;
  }
}

function persistState(state: PersistedAdvisorState): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar si sessionStorage no está disponible o alcanzó cuota
  }
}

type SendPromptOptions = {
  simulateError?: AiErrorSimulationType;
  isRetry?: boolean;
};

type AiAdvisorStoreState = {
  messages: AiChatMessage[];
  draftPrompt: string;
  engineMode: AiEngineMode;
  isLoading: boolean;
  errorMessage: string | null;
  inputValidationError: string | null;
  lastFailedPrompt: string | null;

  setDraftPrompt: (value: string) => void;
  setEngineMode: (mode: AiEngineMode) => void;
  clearError: () => void;
  resetConversation: () => void;
  sendPrompt: (
    promptOverride?: string,
    options?: SendPromptOptions
  ) => Promise<void>;
};

const initialPersisted = loadPersistedState();

export const useAiAdvisorStore = create<AiAdvisorStoreState>((set, get) => ({
  messages: initialPersisted.messages,
  draftPrompt: initialPersisted.draftPrompt,
  engineMode: initialPersisted.engineMode,
  isLoading: false,
  errorMessage: null,
  inputValidationError: null,
  lastFailedPrompt: null,

  setDraftPrompt: (value) => {
    set({ draftPrompt: value, inputValidationError: null });
    persistState({
      messages: get().messages,
      draftPrompt: value,
      engineMode: get().engineMode,
    });
  },

  setEngineMode: (mode) => {
    set({ engineMode: mode, errorMessage: null });
    persistState({
      messages: get().messages,
      draftPrompt: get().draftPrompt,
      engineMode: mode,
    });
  },

  clearError: () => set({ errorMessage: null, lastFailedPrompt: null }),

  resetConversation: () => {
    set({
      messages: [],
      draftPrompt: '',
      errorMessage: null,
      inputValidationError: null,
      lastFailedPrompt: null,
    });
    persistState({
      messages: [],
      draftPrompt: '',
      engineMode: get().engineMode,
    });
  },

  sendPrompt: async (promptOverride, options) => {
    if (get().isLoading) return;

    const rawPrompt =
      typeof promptOverride === 'string' ? promptOverride : get().draftPrompt;

    const validation = validateAdvisorInput(rawPrompt);
    if (!validation.ok || !validation.prompt) {
      set({
        inputValidationError:
          validation.error ??
          'Escribe al menos 8 caracteres para consultar a Picow.',
      });
      return;
    }

    const cleanPrompt = validation.prompt;
    const currentMessages = get().messages;
    const lastMessage = currentMessages[currentMessages.length - 1];
    const shouldSkipDuplicateUserBubble =
      Boolean(options?.isRetry) ||
      (lastMessage?.role === 'user' && lastMessage.text === cleanPrompt);

    const nextMessages: AiChatMessage[] = shouldSkipDuplicateUserBubble
      ? currentMessages
      : [
          ...currentMessages,
          {
            id: `user-${Date.now()}`,
            role: 'user',
            text: cleanPrompt,
            createdAt: new Date().toLocaleTimeString('es-EC', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ];

    const nextDraft =
      typeof promptOverride === 'string' ? get().draftPrompt : '';

    set({
      messages: nextMessages,
      draftPrompt: nextDraft,
      isLoading: true,
      errorMessage: null,
      inputValidationError: null,
      lastFailedPrompt: null,
    });

    persistState({
      messages: nextMessages,
      draftPrompt: nextDraft,
      engineMode: get().engineMode,
    });

    try {
      const result = await requestStylistAdvice({
        prompt: cleanPrompt,
        mode: get().engineMode,
        history: nextMessages,
        simulateError: options?.simulateError,
      });

      const assistantMsg: AiChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        text: result.response.analysis,
        createdAt: new Date().toLocaleTimeString('es-EC', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        source: result.source,
        structured: result.response,
      };

      const updatedMessages = [...get().messages, assistantMsg];
      set({
        messages: updatedMessages,
        isLoading: false,
        errorMessage: null,
        lastFailedPrompt: null,
      });

      persistState({
        messages: updatedMessages,
        draftPrompt: get().draftPrompt,
        engineMode: get().engineMode,
      });
    } catch (err) {
      const friendlyMessage =
        err instanceof Error
          ? err.message
          : 'Ocurrió un fallo inesperado al contactar a Picow.';

      set({
        isLoading: false,
        errorMessage: friendlyMessage,
        lastFailedPrompt: cleanPrompt,
      });
    }
  },
}));
