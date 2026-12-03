import type {
  AgentAskResponse,
  AgentPolicy,
  AgentRunLog,
  AgentStateSnapshot,
  JupiterOracleQuote,
  PortfolioSnapshot,
  PresetWallet,
  RadarSnapshot,
  TokenDeepInspection,
} from '@shared/types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string; message?: string }).error || (data as { message?: string }).message || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  timestamp: string;
  coingecko: { ok: boolean; message: string };
  solana: { slot: number; network: string };
  agent: {
    running: boolean;
    totalRuns: number;
    watchAddress: string;
    nextTickAt: string | null;
  };
  presets: PresetWallet[];
  quickInspectMints: Array<{ mint: string; symbol: string; name: string }>;
}

export interface BlinkPreviewResponse {
  actionPath: string;
  actionUrl: string;
  solanaActionUri: string;
  dialToUrl: string;
  quote: JupiterOracleQuote;
}

export interface ActionGetPayload {
  type: 'action';
  icon: string;
  title: string;
  description: string;
  label: string;
  links?: {
    actions: Array<{
      type: string;
      label: string;
      href: string;
      parameters?: Array<{ name: string; label: string; required?: boolean }>;
    }>;
  };
}

export interface ActionPostPayload {
  type: 'transaction';
  transaction: string;
  message: string;
  geckopilot?: {
    mode: 'jupiter_swap' | 'memo_attestation_fallback';
    quote: JupiterOracleQuote;
  };
}

export const api = {
  getHealth: () => requestJson<HealthResponse>('/api/health'),
  getPortfolio: (address: string) => requestJson<PortfolioSnapshot>(`/api/portfolio/${encodeURIComponent(address)}`),
  getToken: (mint: string) => requestJson<TokenDeepInspection>(`/api/token/${encodeURIComponent(mint)}`),
  getRadar: () => requestJson<RadarSnapshot>('/api/radar'),
  getAgentState: () => requestJson<AgentStateSnapshot>('/api/agent/state'),
  updatePolicy: (patch: Partial<AgentPolicy>) =>
    requestJson<{ state: AgentStateSnapshot; run: AgentRunLog }>('/api/agent/policy', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  triggerAgentTick: () =>
    requestJson<{ run: AgentRunLog; state: AgentStateSnapshot }>('/api/agent/tick', {
      method: 'POST',
    }),
  toggleAgent: (running?: boolean) =>
    requestJson<AgentStateSnapshot>('/api/agent/toggle', {
      method: 'POST',
      body: JSON.stringify(running === undefined ? {} : { running }),
    }),
  askAgent: (question: string, address?: string) =>
    requestJson<AgentAskResponse>('/api/agent/ask', {
      method: 'POST',
      body: JSON.stringify({ question, address }),
    }),
  getActionsJson: () => requestJson<{ rules: Array<{ pathPattern: string; apiPath: string }> }>('/actions.json'),
  getActionMetadata: (actionPath: string) => requestJson<ActionGetPayload>(actionPath),
  getBlinkPreview: (params: { inputMint: string; outputMint: string; amount: number; slippageBps?: number }) => {
    const qs = new URLSearchParams({
      inputMint: params.inputMint,
      outputMint: params.outputMint,
      amount: String(params.amount),
      slippageBps: String(params.slippageBps ?? 50),
    });
    return requestJson<BlinkPreviewResponse>(`/api/blink-preview?${qs.toString()}`);
  },
  postActionTransaction: (actionPath: string, account: string) =>
    requestJson<ActionPostPayload>(actionPath, {
      method: 'POST',
      body: JSON.stringify({ account }),
    }),
};
