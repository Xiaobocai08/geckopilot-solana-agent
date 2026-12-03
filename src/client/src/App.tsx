import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  ExternalLink,
  Radar,
  SearchCode,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AgentPolicy,
  AgentStateSnapshot,
  BlinkActionProposal,
  PortfolioSnapshot,
  PresetWallet,
} from '@shared/types';
import { PRESET_WALLETS, QUICK_INSPECT_MINTS } from '@shared/tokens';
import { api } from './lib/api';
import { shortAddr } from './lib/format';
import {
  detectSolanaWallets,
  signAndSendBase64Transaction,
  type DetectedWallet,
  type InjectedSolanaProvider,
} from './lib/wallet';
import { AgentLoopView } from './components/AgentLoopView';
import { PortfolioView } from './components/PortfolioView';
import { RadarBlinksView } from './components/RadarBlinksView';
import { TokenInspectorView } from './components/TokenInspectorView';
import { WalletModal } from './components/WalletModal';

type TabId = 'portfolio' | 'agent' | 'inspector' | 'radar';

export function App() {
  const [tab, setTab] = useState<TabId>('portfolio');
  const [presets, setPresets] = useState<PresetWallet[]>(PRESET_WALLETS);
  const [quickMints, setQuickMints] = useState(QUICK_INSPECT_MINTS);
  const [activeAddress, setActiveAddress] = useState(PRESET_WALLETS[0].address);
  const [selectedMint, setSelectedMint] = useState(QUICK_INSPECT_MINTS[0].mint);

  const [portfolio, setPortfolio] = useState<PortfolioSnapshot | null>(null);
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [portfolioError, setPortfolioError] = useState<string | null>(null);

  const [agentState, setAgentState] = useState<AgentStateSnapshot | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [solanaSlot, setSolanaSlot] = useState<number | null>(null);

  const [stagedBlink, setStagedBlink] = useState<{
    inputMint: string;
    outputMint: string;
    amount: number;
  } | null>(null);

  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [detectedWallets, setDetectedWallets] = useState<DetectedWallet[]>([]);
  const [connectedWallet, setConnectedWallet] = useState<string | null>(null);
  const [connectedWalletName, setConnectedWalletName] = useState<string | null>(null);
  const [connectedProvider, setConnectedProvider] = useState<InjectedSolanaProvider | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 5000);
  }, []);

  const fetchPortfolio = useCallback(async (address: string) => {
    setPortfolioLoading(true);
    setPortfolioError(null);
    try {
      const snap = await api.getPortfolio(address);
      setPortfolio(snap);
      setSolanaSlot(snap.solanaSlot);
    } catch (err) {
      setPortfolioError(err instanceof Error ? err.message : 'Failed to inspect portfolio');
    } finally {
      setPortfolioLoading(false);
    }
  }, []);

  const refreshAgentState = useCallback(async () => {
    try {
      const st = await api.getAgentState();
      setAgentState(st);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  // Initial load: health + agent state + portfolio + wallet detection
  useEffect(() => {
    setDetectedWallets(detectSolanaWallets());
    api
      .getHealth()
      .then((h) => {
        if (h.presets?.length) setPresets(h.presets);
        if (h.quickInspectMints?.length) setQuickMints(h.quickInspectMints);
        if (h.solana?.slot) setSolanaSlot(h.solana.slot);
      })
      .catch(() => {});

    void refreshAgentState();
    const poll = setInterval(() => {
      void refreshAgentState();
    }, 15_000);
    return () => clearInterval(poll);
  }, [refreshAgentState]);

  useEffect(() => {
    void fetchPortfolio(activeAddress);
  }, [activeAddress, fetchPortfolio]);

  const handleSelectAddress = (addr: string) => {
    setActiveAddress(addr);
  };

  const handleRunTick = async () => {
    setAgentBusy(true);
    try {
      const res = await api.triggerAgentTick();
      setAgentState(res.state);
      if (res.state.policy.watchAddress === activeAddress) {
        await fetchPortfolio(activeAddress);
      }
      showToast('ok', `Autonomous tick ${res.run.runId} completed (${res.run.alerts.length} signals, ${res.run.durationMs}ms).`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Tick failed');
    } finally {
      setAgentBusy(false);
    }
  };

  const handleSavePolicy = async (patch: Partial<AgentPolicy>) => {
    setAgentBusy(true);
    try {
      const res = await api.updatePolicy(patch);
      setAgentState(res.state);
      if (patch.watchAddress && patch.watchAddress !== activeAddress) {
        setActiveAddress(patch.watchAddress);
      }
      showToast('ok', `Policy updated and verified in ${res.run.runId}.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Policy update failed');
    } finally {
      setAgentBusy(false);
    }
  };

  const handleToggleAgent = async (running: boolean) => {
    const st = await api.toggleAgent(running);
    setAgentState(st);
    showToast('ok', st.running ? 'Autonomous loop resumed.' : 'Autonomous loop paused.');
  };

  const handleConnectWallet = async (wallet: DetectedWallet) => {
    try {
      const res = await wallet.provider.connect();
      const pubkey = res?.publicKey?.toBase58() || wallet.provider.publicKey?.toBase58();
      if (!pubkey) throw new Error('Wallet returned no public key');
      setConnectedWallet(pubkey);
      setConnectedWalletName(wallet.name);
      setConnectedProvider(wallet.provider);
      setActiveAddress(pubkey);
      setWalletModalOpen(false);
      showToast('ok', `Connected ${wallet.name}: ${shortAddr(pubkey, 6)}`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Wallet connection rejected');
    }
  };

  const handleDisconnectWallet = async () => {
    try {
      await connectedProvider?.disconnect();
    } catch {
      // ignore
    }
    setConnectedWallet(null);
    setConnectedWalletName(null);
    setConnectedProvider(null);
    setWalletModalOpen(false);
  };

  const handleOpenBlink = (proposal: BlinkActionProposal) => {
    setStagedBlink({
      inputMint: proposal.inputMint,
      outputMint: proposal.outputMint,
      amount: proposal.suggestedAmount,
    });
    setTab('radar');
  };

  const handleExecuteBlink = async (proposal: BlinkActionProposal) => {
    if (!connectedProvider || !connectedWallet) {
      handleOpenBlink(proposal);
      return;
    }
    try {
      const built = await api.postActionTransaction(proposal.actionPath, connectedWallet);
      const sig = await signAndSendBase64Transaction(connectedProvider, built.transaction);
      showToast('ok', `Blink transaction sent! Signature: ${shortAddr(sig, 8)}`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Blink execution failed');
    }
  };

  const handleSignBase64Tx = async (base64Tx: string, message: string) => {
    if (!connectedProvider) {
      showToast('err', 'Connect a Solana wallet first to sign transactions.');
      return;
    }
    const sig = await signAndSendBase64Transaction(connectedProvider, base64Tx);
    showToast('ok', `${message} · Sig: ${shortAddr(sig, 8)}`);
  };

  const navItems: Array<{ id: TabId; label: string; icon: typeof Activity; badge?: string }> = [
    { id: 'portfolio', label: 'Portfolio Guardian', icon: Activity },
    {
      id: 'agent',
      label: 'Autonomous Loop',
      icon: Bot,
      badge: agentState ? String(agentState.totalRuns) : undefined,
    },
    { id: 'inspector', label: 'SPL Inspector', icon: SearchCode },
    { id: 'radar', label: 'Radar & Blinks Studio', icon: Radar },
  ];

  return (
    <div className="min-h-screen bg-[#06090F] text-slate-100">
      {/* Top Institutional Navigation Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#06090F]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <img
              src="/geckopilot-icon.svg"
              alt="GeckoPilot"
              className="h-9 w-9 rounded-xl border border-emerald-500/30 shadow-[0_0_20px_rgba(20,241,149,0.16)]"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white">GeckoPilot</span>
                <span className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  SOLANA AGENT
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                Autonomous Long-Tail Portfolio Guardian & Blinks
              </div>
            </div>
          </div>

          {/* Primary Navigation Tabs */}
          <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800/80 bg-[#0B111C] p-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-200 shadow-[inset_0_0_0_1px_rgba(20,241,149,0.35)]'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Status & Wallet Button */}
          <div className="flex items-center gap-2.5">
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1.5 rounded-lg border border-lime-500/30 bg-lime-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-lime-300 transition hover:bg-lime-500/20 md:inline-flex"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Powered by CoinGecko API</span>
            </a>

            <button
              onClick={() => setWalletModalOpen(true)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                connectedWallet
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700 bg-[#0B111C] text-slate-200 hover:border-emerald-500/50 hover:text-white'
              }`}
            >
              <Wallet className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-mono">
                {connectedWallet ? shortAddr(connectedWallet, 4) : 'Connect Wallet'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2 rounded-xl border border-slate-700 bg-[#0B111C] px-4 py-3 text-xs shadow-2xl">
          <CheckCircle2 className={`h-4 w-4 shrink-0 ${toast.kind === 'ok' ? 'text-emerald-400' : 'text-rose-400'}`} />
          <span className="text-slate-200">{toast.text}</span>
          <button onClick={() => setToast(null)} className="ml-2 text-slate-500 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {tab === 'portfolio' && (
          <PortfolioView
            portfolio={portfolio}
            loading={portfolioLoading}
            error={portfolioError}
            agentState={agentState}
            presets={presets}
            activeAddress={activeAddress}
            onSelectAddress={handleSelectAddress}
            onRefresh={() => void fetchPortfolio(activeAddress)}
            onRunTick={handleRunTick}
            tickBusy={agentBusy}
            onInspectToken={(mint) => {
              setSelectedMint(mint);
              setTab('inspector');
            }}
            onOpenBlink={handleOpenBlink}
            onExecuteBlink={handleExecuteBlink}
            connectedWallet={connectedWallet}
          />
        )}

        {tab === 'agent' && (
          <AgentLoopView
            agentState={agentState}
            onSavePolicy={handleSavePolicy}
            onToggleRunning={handleToggleAgent}
            onRunTick={handleRunTick}
            onOpenBlink={handleOpenBlink}
            busy={agentBusy}
          />
        )}

        {tab === 'inspector' && (
          <TokenInspectorView
            selectedMint={selectedMint}
            onSelectMint={setSelectedMint}
            quickMints={quickMints}
            onStageBlink={(inMint, outMint, amt) => {
              setStagedBlink({ inputMint: inMint, outputMint: outMint, amount: amt });
              setTab('radar');
            }}
          />
        )}

        {tab === 'radar' && (
          <RadarBlinksView
            initialBlink={stagedBlink}
            connectedWallet={connectedWallet}
            defaultTestAccount={activeAddress}
            onInspectToken={(mint) => {
              setSelectedMint(mint);
              setTab('inspector');
            }}
            onSignBase64Tx={handleSignBase64Tx}
          />
        )}
      </main>

      {/* Footer Attribution */}
      <footer className="mt-8 border-t border-slate-800/80 bg-[#05080D] py-4">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 text-[11px] text-slate-500 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-300">GeckoPilot</span>
            <span>·</span>
            <span>Solana Mainnet-Beta {solanaSlot ? `(Slot #${solanaSlot.toLocaleString('en-US')})` : ''}</span>
            <span>·</span>
            <span>Solana Actions / Blinks v2.2</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-lime-400 hover:underline"
            >
              Market & DEX Data Powered by CoinGecko API & GeckoTerminal
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </footer>

      <WalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        wallets={detectedWallets}
        connectedAddress={connectedWallet}
        connectedName={connectedWalletName}
        onConnect={handleConnectWallet}
        onDisconnect={handleDisconnectWallet}
      />
    </div>
  );
}
