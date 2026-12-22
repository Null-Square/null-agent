import type { AIChatConfig } from '@/types/chat';

export interface ConfigState {
  value: AIChatConfig;
}

export type ConfigAction =
  | { type: 'config/set'; payload: Partial<AIChatConfig> }
  | { type: 'config/setUsage'; payload: AIChatConfig['usage'] };

export const initialConfigState: ConfigState = {
  value: {
    title: 'NULL AI.',
    subtitle: 'Your AI Security Assistant. Analyze, detect, and protect your digital assets',
    placeholder: 'Analyze my',
    conversationPlaceholder:
      'Ask NULL AI anything about your security or infrastructure concerns...',
  },
};

export const configReducer = (
  state: ConfigState = initialConfigState,
  action: ConfigAction
): ConfigState => {
  switch (action.type) {
    case 'config/set':
      return { ...state, value: { ...state.value, ...action.payload } };
    case 'config/setUsage': {
      // An event tells only a part of it. What it leaves open stays as it was.
      const told = Object.fromEntries(Object.entries(action.payload ?? {}).filter(([, value]) => value !== undefined));
      return { ...state, value: { ...state.value, usage: { ...state.value.usage, ...told } } };
    }
    default:
      return state;
  }
};

export const configSelectors = {
  value: (state: ConfigState) => state.value,
};
