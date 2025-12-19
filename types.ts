
export enum BridgeProtocol {
  CCTP = 'CCTP',
  LAYERZERO = 'LayerZero',
  BURN_MINT = 'Burn & Mint',
  LIQUIDITY_POOL = 'Liquidity Pool'
}

export enum NetworkType {
  MAINNET = 'Mainnet',
  TESTNET = 'Testnet',
  TENDERLY = 'Tenderly V-Net',
  FORK = 'Local Fork'
}

export interface Chain {
  id: string; // Keep as string for flexibility, but usually numeric
  name: string;
  type: NetworkType;
  rpcUrls: string[]; 
  nativeCurrency: string;
  icon: string;
  explorer?: string;
  chainId: number; // Real numeric chain ID for Viem/Wallets
}

export interface BridgeState {
  sourceChain: Chain | null;
  destChain: Chain | null;
  protocol: BridgeProtocol;
  amount: string;
  asset: string;
  status: 'idle' | 'approving' | 'preparing' | 'burning' | 'attesting' | 'verifying' | 'minting' | 'completed' | 'error';
  autoApprove: boolean;
  bypassRpcValidation: boolean; // New flag to handle unresponsive simulation nodes
  mintAuthorityEnabled: boolean;
  gasLimit: string;
  nonce: string;
  sourceRpcIndex: number;
  destRpcIndex: number;
  customSourceRpc: string;
  customDestRpc: string;
  rpcHealth: { [key: string]: 'healthy' | 'unresponsive' | 'checking' };
  customTokenAddress: string;
  customTokenDetails: { symbol: string; icon: string } | null;
  failoverEvents: string[];
}

export interface AIAnalysis {
  riskAssessment: string;
  steps: string[];
  estimatedFees: string;
  technicalNote: string;
}
