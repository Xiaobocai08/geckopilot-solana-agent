import type { PresetWallet } from './types.js';

export interface KnownTokenMeta {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  coingeckoId: string;
  category: 'SOL' | 'STABLE' | 'BLUECHIP' | 'LONG_TAIL';
}

export const SOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

export const KNOWN_SOLANA_TOKENS: KnownTokenMeta[] = [
  {
    mint: SOL_MINT,
    symbol: 'SOL',
    name: 'Solana',
    decimals: 9,
    coingeckoId: 'solana',
    category: 'SOL',
  },
  {
    mint: USDC_MINT,
    symbol: 'USDC',
    name: 'USD Coin',
    decimals: 6,
    coingeckoId: 'usd-coin',
    category: 'STABLE',
  },
  {
    mint: USDT_MINT,
    symbol: 'USDT',
    name: 'Tether',
    decimals: 6,
    coingeckoId: 'tether',
    category: 'STABLE',
  },
  {
    mint: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
    symbol: 'PYUSD',
    name: 'PayPal USD',
    decimals: 6,
    coingeckoId: 'paypal-usd',
    category: 'STABLE',
  },
  {
    mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
    symbol: 'JitoSOL',
    name: 'Jito Staked SOL',
    decimals: 9,
    coingeckoId: 'jito-staked-sol',
    category: 'SOL',
  },
  {
    mint: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So',
    symbol: 'mSOL',
    name: 'Marinade Staked SOL',
    decimals: 9,
    coingeckoId: 'msol',
    category: 'SOL',
  },
  {
    mint: 'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1',
    symbol: 'bSOL',
    name: 'BlazeStake Staked SOL',
    decimals: 9,
    coingeckoId: 'blazestake-staked-sol',
    category: 'SOL',
  },
  {
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    symbol: 'JUP',
    name: 'Jupiter',
    decimals: 6,
    coingeckoId: 'jupiter-exchange-solana',
    category: 'BLUECHIP',
  },
  {
    mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
    symbol: 'JTO',
    name: 'Jito',
    decimals: 9,
    coingeckoId: 'jito-governance-token',
    category: 'BLUECHIP',
  },
  {
    mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
    symbol: 'PYTH',
    name: 'Pyth Network',
    decimals: 6,
    coingeckoId: 'pyth-network',
    category: 'BLUECHIP',
  },
  {
    mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    symbol: 'RAY',
    name: 'Raydium',
    decimals: 6,
    coingeckoId: 'raydium',
    category: 'BLUECHIP',
  },
  {
    mint: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
    symbol: 'RENDER',
    name: 'Render',
    decimals: 8,
    coingeckoId: 'render-token',
    category: 'BLUECHIP',
  },
  {
    mint: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux',
    symbol: 'HNT',
    name: 'Helium',
    decimals: 8,
    coingeckoId: 'helium',
    category: 'BLUECHIP',
  },
  {
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    symbol: 'BONK',
    name: 'Bonk',
    decimals: 5,
    coingeckoId: 'bonk',
    category: 'LONG_TAIL',
  },
  {
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    symbol: 'WIF',
    name: 'dogwifhat',
    decimals: 6,
    coingeckoId: 'dogwifcoin',
    category: 'LONG_TAIL',
  },
  {
    mint: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE',
    symbol: 'ORCA',
    name: 'Orca',
    decimals: 6,
    coingeckoId: 'orca',
    category: 'LONG_TAIL',
  },
  {
    mint: 'KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS',
    symbol: 'KMNO',
    name: 'Kamino',
    decimals: 6,
    coingeckoId: 'kamino',
    category: 'LONG_TAIL',
  },
  {
    mint: 'TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6',
    symbol: 'TNSR',
    name: 'Tensor',
    decimals: 9,
    coingeckoId: 'tensor',
    category: 'LONG_TAIL',
  },
  {
    mint: 'DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7',
    symbol: 'DRIFT',
    name: 'Drift Protocol',
    decimals: 6,
    coingeckoId: 'drift-protocol',
    category: 'LONG_TAIL',
  },
  {
    mint: 'WENWENvqqNya429ubCdR81ZmD69brwQaaBYY6p3LCpk',
    symbol: 'WEN',
    name: 'Wen',
    decimals: 5,
    coingeckoId: 'wen-4',
    category: 'LONG_TAIL',
  },
  {
    mint: '27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4',
    symbol: 'JLP',
    name: 'Jupiter Perps LP',
    decimals: 6,
    coingeckoId: 'jupiter-perpetuals-liquidity-provider-token',
    category: 'BLUECHIP',
  },
  {
    mint: 'MNDEFzGvMt87ueuHvVU9VcTqsAP5b3fTGPsHuuPA5ey',
    symbol: 'MNDE',
    name: 'Marinade',
    decimals: 9,
    coingeckoId: 'marinade',
    category: 'LONG_TAIL',
  },
  {
    mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
    symbol: 'POPCAT',
    name: 'Popcat',
    decimals: 9,
    coingeckoId: 'popcat',
    category: 'LONG_TAIL',
  },
  {
    mint: 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5',
    symbol: 'MEW',
    name: 'cat in a dogs world',
    decimals: 5,
    coingeckoId: 'cat-in-a-dogs-world',
    category: 'LONG_TAIL',
  },
  {
    mint: '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN',
    symbol: 'TRUMP',
    name: 'Official Trump',
    decimals: 6,
    coingeckoId: 'official-trump',
    category: 'LONG_TAIL',
  },
];

export const KNOWN_TOKEN_BY_MINT = new Map<string, KnownTokenMeta>(
  KNOWN_SOLANA_TOKENS.map((t) => [t.mint, t]),
);

export const KNOWN_TOKEN_BY_CG_ID = new Map<string, KnownTokenMeta>(
  KNOWN_SOLANA_TOKENS.map((t) => [t.coingeckoId, t]),
);

export const PRESET_WALLETS: PresetWallet[] = [
  {
    address: '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY',
    label: 'Toly Public Wallet',
    tag: 'SOL + Long-Tail',
    description: 'High SOL concentration with BONK, WEN, USDC, TNSR, and 660+ long-tail SPL accounts',
  },
  {
    address: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
    label: 'Solana Mega Treasury',
    tag: '14+ DeFi SPLs',
    description: 'Live Mainnet institutional vault holding SOL, JUP, PYTH, JTO, KMNO, TNSR, RAY, RENDER, WIF & BONK',
  },
  {
    address: '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9',
    label: 'Multi-Stable Ops Vault',
    tag: 'Overweight Stables',
    description: 'Heavy USDC/USDT stablecoin treasury with SOL, RENDER, and multi-ATA SPL holdings',
  },
];

export const QUICK_INSPECT_MINTS: Array<{ mint: string; symbol: string; name: string }> = [
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter' },
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk' },
  { mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', symbol: 'PYTH', name: 'Pyth Network' },
  { mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', symbol: 'WIF', name: 'dogwifhat' },
  { mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', symbol: 'JTO', name: 'Jito' },
  { mint: 'KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS', symbol: 'KMNO', name: 'Kamino' },
  { mint: 'TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6', symbol: 'TNSR', name: 'Tensor' },
  { mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', symbol: 'RAY', name: 'Raydium' },
  { mint: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof', symbol: 'RENDER', name: 'Render' },
];
