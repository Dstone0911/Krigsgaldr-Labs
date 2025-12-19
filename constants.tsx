
import { Chain, NetworkType, BridgeProtocol } from './types';

export const PROTOCOLS = [
  { id: BridgeProtocol.CCTP, name: 'CCTP (Circle)', description: 'Native USDC mint/burn protocol', color: 'text-blue-400' },
  { id: BridgeProtocol.LAYERZERO, name: 'LayerZero V2', description: 'Omnichain messaging protocol', color: 'text-purple-400' },
  { id: BridgeProtocol.BURN_MINT, name: 'Burn & Mint', description: 'Classic lock-less synthetic bridging', color: 'text-orange-400' },
  { id: BridgeProtocol.LIQUIDITY_POOL, name: 'Liquidity Pool', description: 'Instant swaps via market makers', color: 'text-green-400' },
];

export const CCTP_MESSENGER: Record<string, string> = {
  '1': '0xbd3fa81b58ba92a821df744230142fb042eaf303',
  '42161': '0x19330d1d60d3d57894e77ef790938f4561025251',
  '10': '0x2b4069517957797b43634823c967b233a7ad971a',
  '8453': '0x1682ae6375c30c88bc6415d89916270e0539b99a',
  '137': '0xac3354397223b2c95781a57e3240e340c6bc1b8a',
  '11155111': '0x9f3daed09e144a1e9480a40d51b7596008b8b394',
};

export const LZ_V2_ENDPOINTS: Record<string, string> = {
  '1': '0x1a44076050125825900e736c501f859c50fE720c',
  '42161': '0x1a44076050125825900e736c501f859c50fE720c',
  '10': '0x1a44076050125825900e736c501f859c50fE720c',
  '11155111': '0x6EDDE659455203A0F7466548f08a59960787d559',
};

export const USDC_ADDRESSES: Record<string, string> = {
  '1': '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  '137': '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
  '42161': '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
  '10': '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
  '8453': '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  '11155111': '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
  '80002': '0x41e94eb019c0762f9bfcf9fb1e58725bfb0e7582',
};

export const CCTP_DOMAINS: Record<string, number> = {
  '1': 0,
  '11155111': 0,
  '43114': 1,
  '10': 2,
  '42161': 3,
  '8453': 6,
  '137': 7,
};

export const CHAINS: Chain[] = [
  { id: '1', chainId: 1, name: 'Ethereum Mainnet', type: NetworkType.MAINNET, nativeCurrency: 'ETH', icon: 'https://cryptologos.cc/logos/ethereum-eth-logo.png', rpcUrls: ['https://eth.llamarpc.com', 'https://cloudflare-eth.com'] },
  { id: '137', chainId: 137, name: 'Polygon', type: NetworkType.MAINNET, nativeCurrency: 'POL', icon: 'https://cryptologos.cc/logos/polygon-matic-logo.png', rpcUrls: ['https://polygon-rpc.com'] },
  { id: '42161', chainId: 42161, name: 'Arbitrum One', type: NetworkType.MAINNET, nativeCurrency: 'ETH', icon: 'https://cryptologos.cc/logos/arbitrum-arb-logo.png', rpcUrls: ['https://arb1.arbitrum.io/rpc'] },
  { id: '10', chainId: 10, name: 'Optimism', type: NetworkType.MAINNET, nativeCurrency: 'ETH', icon: 'https://cryptologos.cc/logos/optimism-ethereum-op-logo.png', rpcUrls: ['https://mainnet.optimism.io'] },
  { id: '8453', chainId: 8453, name: 'Base', type: NetworkType.MAINNET, nativeCurrency: 'ETH', icon: 'https://cryptologos.cc/logos/base-base-logo.png', rpcUrls: ['https://mainnet.base.org'] },
  
  { id: '11155111', chainId: 11155111, name: 'Sepolia Testnet', type: NetworkType.TESTNET, nativeCurrency: 'ETH', icon: 'https://cryptologos.cc/logos/ethereum-eth-logo.png', rpcUrls: ['https://rpc.sepolia.org'] },
  { id: '80002', chainId: 80002, name: 'Polygon Amoy', type: NetworkType.TESTNET, nativeCurrency: 'POL', icon: 'https://cryptologos.cc/logos/polygon-matic-logo.png', rpcUrls: ['https://rpc-amoy.polygon.technology'] },
  
  { id: 'v-net-1', chainId: 1, name: 'Tenderly V-Net Mainnet', type: NetworkType.TENDERLY, nativeCurrency: 'ETH', icon: 'https://cdn.worldvectorlogo.com/logos/tenderly.svg', rpcUrls: ['https://rpc.vnet.tenderly.co/sim-1'] },
  { id: 'v-net-base', chainId: 8453, name: 'Tenderly V-Net Base', type: NetworkType.TENDERLY, nativeCurrency: 'ETH', icon: 'https://cdn.worldvectorlogo.com/logos/tenderly.svg', rpcUrls: ['https://rpc.vnet.tenderly.co/sim-base'] },
  { id: 'fork-1', chainId: 31337, name: 'Local Hardhat Fork', type: NetworkType.FORK, nativeCurrency: 'ETH', icon: 'https://foundry-rs.github.io/foundry/book/images/anvil.png', rpcUrls: ['http://127.0.0.1:8545'] },
];

export const ASSETS = [
  { symbol: 'ETH', name: 'Ethereum', icon: 'https://cryptologos.cc/logos/ethereum-eth-logo.png' },
  { symbol: 'USDC', name: 'USD Coin', icon: 'https://cryptologos.cc/logos/usd-coin-usdc-logo.png' },
  { symbol: 'LINK', name: 'Chainlink', icon: 'https://cryptologos.cc/logos/chainlink-link-logo.png' },
];
