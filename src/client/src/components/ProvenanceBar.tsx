import { Clock, Database, ExternalLink, ShieldCheck } from 'lucide-react';
import type { DataProvenance } from '@shared/types';
import { formatClock } from '../lib/format';

interface ProvenanceBarProps {
  items: DataProvenance[];
  compact?: boolean;
}

function providerStyle(provider: DataProvenance['provider']): string {
  switch (provider) {
    case 'CoinGecko':
      return 'border-lime-500/30 bg-lime-500/10 text-lime-300';
    case 'GeckoTerminal':
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
    case 'Solana RPC':
      return 'border-violet-500/30 bg-violet-500/10 text-violet-300';
    case 'Jupiter':
      return 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300';
  }
}

export function ProvenanceBar({ items, compact = false }: ProvenanceBarProps) {
  if (!items || items.length === 0) return null;

  return (
    <div
      className={`rounded-xl border border-slate-800/80 bg-[#0B111C]/90 ${compact ? 'px-3 py-2' : 'px-4 py-3'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <Database className="h-3.5 w-3.5 text-lime-400" />
          <span>Verified Live Data Provenance</span>
        </div>
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full border border-lime-500/35 bg-lime-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-lime-300 transition hover:bg-lime-500/20"
        >
          <ShieldCheck className="h-3 w-3" />
          <span>Powered by CoinGecko API</span>
          <ExternalLink className="h-2.5 w-2.5 opacity-75" />
        </a>
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        {items.map((item, idx) => (
          <div
            key={`${item.provider}-${item.endpoint}-${idx}`}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-mono ${providerStyle(item.provider)}`}
          >
            <span className="font-semibold">{item.provider}</span>
            <span className="max-w-[230px] truncate opacity-85" title={item.endpoint}>
              {item.endpoint}
            </span>
            <span className="inline-flex items-center gap-0.5 opacity-70">
              <Clock className="h-2.5 w-2.5" />
              {formatClock(item.fetchedAt)}
            </span>
            <span className="rounded bg-black/30 px-1 text-[10px] opacity-80">
              {item.cacheHit ? `cache ${item.ageSeconds}s` : `${item.latencyMs}ms`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
