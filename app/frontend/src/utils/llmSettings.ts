export const LLM_PROVIDER_CONFIGS: Record<string, { baseUrl: string; model: string; supportsJsonMode: boolean; label: string; maxTokens?: number }> = {
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', supportsJsonMode: true, label: 'OpenAI' },
  azure: { baseUrl: 'https://{your-resource}.openai.azure.com/openai/deployments/{deployment}', model: 'gpt-4o', supportsJsonMode: true, label: 'Azure' },
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', supportsJsonMode: true, label: 'DeepSeek' },
  siliconflow: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-72B-Instruct', supportsJsonMode: true, label: 'SiliconFlow' },
  minimax: { baseUrl: 'https://api.minimax.chat/v1', model: 'abab6.5-chat', supportsJsonMode: false, label: 'MiniMax', maxTokens: 1024 },
  local: { baseUrl: 'http://localhost:11434/v1', model: 'llama3.1', supportsJsonMode: false, label: '本地 (Ollama)' },
};

export interface RuntimeLlmSettings {
  provider: string;
  baseUrl: string;
  model: string;
  timeout: number;
  temperature: number;
  maxTokens: number;
  supportsJsonMode: boolean;
  apiKey?: string;
}

export const DEFAULT_RUNTIME_LLM: RuntimeLlmSettings = {
  provider: 'openai',
  baseUrl: LLM_PROVIDER_CONFIGS.openai.baseUrl,
  model: LLM_PROVIDER_CONFIGS.openai.model,
  timeout: 30000,
  temperature: 0.3,
  maxTokens: 2000,
  supportsJsonMode: LLM_PROVIDER_CONFIGS.openai.supportsJsonMode,
};

export function normalizeRuntimeLlm(raw?: any, integration?: any): RuntimeLlmSettings {
  const provider = raw?.provider ?? DEFAULT_RUNTIME_LLM.provider;
  const config = LLM_PROVIDER_CONFIGS[provider] ?? LLM_PROVIDER_CONFIGS.openai;
  return {
    provider,
    baseUrl: raw?.baseUrl ?? integration?.llmBaseUrl ?? config.baseUrl,
    model: raw?.model ?? integration?.llmModel ?? config.model,
    timeout: raw?.timeout ?? DEFAULT_RUNTIME_LLM.timeout,
    temperature: raw?.temperature ?? DEFAULT_RUNTIME_LLM.temperature,
    maxTokens: raw?.maxTokens ?? config.maxTokens ?? DEFAULT_RUNTIME_LLM.maxTokens,
    supportsJsonMode: raw?.supportsJsonMode ?? integration?.llmJsonMode ?? config.supportsJsonMode,
    apiKey: raw?.apiKey,
  };
}

export function syncLlmSettings(existingSettings: any, llmPatch: Partial<RuntimeLlmSettings>) {
  const currentRaw = existingSettings?.llm ?? {};
  const normalized = normalizeRuntimeLlm(currentRaw, existingSettings?.integration);
  const nextLlm = {
    ...currentRaw,
    ...normalized,
    ...llmPatch,
  };
  delete nextLlm.hasApiKey;
  delete nextLlm.apiKeyMasked;

  return {
    ...existingSettings,
    llm: nextLlm,
    integration: {
      ...(existingSettings?.integration ?? {}),
      llmBaseUrl: nextLlm.baseUrl,
      llmModel: nextLlm.model,
      llmJsonMode: nextLlm.supportsJsonMode,
    },
  };
}
