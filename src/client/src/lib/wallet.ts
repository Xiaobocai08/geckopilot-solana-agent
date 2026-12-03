import { Transaction, VersionedTransaction } from '@solana/web3.js';

export interface InjectedSolanaProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  publicKey?: { toBase58(): string };
  connect: () => Promise<{ publicKey?: { toBase58(): string } }>;
  disconnect: () => Promise<void>;
  signAndSendTransaction?: (
    tx: VersionedTransaction | Transaction,
  ) => Promise<{ signature: string } | string>;
  signTransaction?: (tx: VersionedTransaction | Transaction) => Promise<VersionedTransaction | Transaction>;
}

export interface DetectedWallet {
  id: 'phantom' | 'solflare' | 'backpack' | 'solana';
  name: string;
  provider: InjectedSolanaProvider;
}

export function detectSolanaWallets(): DetectedWallet[] {
  const win = window as unknown as {
    phantom?: { solana?: InjectedSolanaProvider };
    solflare?: InjectedSolanaProvider;
    backpack?: { solana?: InjectedSolanaProvider };
    solana?: InjectedSolanaProvider;
  };

  const found: DetectedWallet[] = [];
  if (win.phantom?.solana) {
    found.push({ id: 'phantom', name: 'Phantom', provider: win.phantom.solana });
  }
  if (win.solflare) {
    found.push({ id: 'solflare', name: 'Solflare', provider: win.solflare });
  }
  if (win.backpack?.solana) {
    found.push({ id: 'backpack', name: 'Backpack', provider: win.backpack.solana });
  }
  if (found.length === 0 && win.solana) {
    found.push({ id: 'solana', name: 'Solana Wallet', provider: win.solana });
  }
  return found;
}

export async function signAndSendBase64Transaction(
  provider: InjectedSolanaProvider,
  base64Tx: string,
): Promise<string> {
  const rawBytes = Uint8Array.from(atob(base64Tx), (c) => c.charCodeAt(0));
  let tx: VersionedTransaction | Transaction;
  try {
    tx = VersionedTransaction.deserialize(rawBytes);
  } catch {
    tx = Transaction.from(rawBytes);
  }

  if (!provider.signAndSendTransaction) {
    throw new Error('Connected wallet does not support signAndSendTransaction');
  }
  const result = await provider.signAndSendTransaction(tx);
  return typeof result === 'string' ? result : result.signature;
}
