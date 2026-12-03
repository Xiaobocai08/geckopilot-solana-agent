import { ExternalLink, Shield, Wallet, X } from 'lucide-react';
import type { DetectedWallet } from '../lib/wallet';
import { shortAddr } from '../lib/format';

interface WalletModalProps {
  open: boolean;
  onClose: () => void;
  wallets: DetectedWallet[];
  connectedAddress: string | null;
  connectedName: string | null;
  onConnect: (wallet: DetectedWallet) => Promise<void>;
  onDisconnect: () => Promise<void>;
}

export function WalletModal({
  open,
  onClose,
  wallets,
  connectedAddress,
  connectedName,
  onConnect,
  onDisconnect,
}: WalletModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0B111C] p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <Wallet className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">Solana Wallet Connection</h3>
              <p className="text-xs text-slate-400">Sign autonomous Blink rebalance transactions</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {connectedAddress ? (
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
            <div className="text-xs text-emerald-300">Connected via {connectedName}</div>
            <div className="mt-1 font-mono text-sm text-white">{shortAddr(connectedAddress, 10)}</div>
            <button
              onClick={() => void onDisconnect()}
              className="mt-3 w-full rounded-lg border border-rose-500/40 bg-rose-500/10 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
            >
              Disconnect Wallet
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {wallets.length > 0 ? (
              wallets.map((w) => (
                <button
                  key={w.id}
                  onClick={() => void onConnect(w)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0F172A] px-4 py-3 text-left transition hover:border-emerald-500/50 hover:bg-slate-900"
                >
                  <div>
                    <div className="text-sm font-semibold text-white">{w.name}</div>
                    <div className="text-[11px] text-emerald-400">Detected in browser</div>
                  </div>
                  <span className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
                    Connect
                  </span>
                </button>
              ))
            ) : (
              <div className="rounded-xl border border-slate-800 bg-[#080D16] p-4 text-xs text-slate-300">
                <p className="font-medium text-slate-200">No injected Solana wallet detected in this browser.</p>
                <p className="mt-1.5 leading-relaxed text-slate-400">
                  Install Phantom, Solflare, or Backpack to sign live Blinks directly — or continue using instant read-only
                  Mainnet inspection and our built-in <span className="text-emerald-300">POST /api/actions/rebalance</span>{' '}
                  Blink Transaction Builder.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href="https://phantom.app/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-slate-600"
                  >
                    Phantom <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href="https://solflare.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-slate-600"
                  >
                    Solflare <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href="https://backpack.app/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-slate-600"
                  >
                    Backpack <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex items-center gap-2 rounded-lg bg-slate-900/80 px-3 py-2 text-[11px] text-slate-400">
          <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span>Non-custodial: GeckoPilot never touches private keys. Swaps execute via oracle-verified Solana Blinks.</span>
        </div>
      </div>
    </div>
  );
}
