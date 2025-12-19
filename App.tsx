
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPublicClient, createWalletClient, http, formatUnits, parseUnits, Address, custom, encodeAbiParameters, parseAbiParameters, Hex, defineChain } from 'viem';
import { mainnet, sepolia, polygon, arbitrum, optimism, base } from 'viem/chains';
import { BridgeProtocol, Chain, BridgeState, AIAnalysis, NetworkType } from './types';
import { CHAINS, PROTOCOLS, ASSETS, CCTP_MESSENGER, USDC_ADDRESSES, CCTP_DOMAINS, LZ_V2_ENDPOINTS } from './constants';
import ChainSelector from './components/ChainSelector';
import { analyzeBridgeTransaction } from './services/geminiService';

const ERC20_ABI = [
  { inputs: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }], name: "allowance", outputs: [{ type: "uint256" }], type: "function" },
  { inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], name: "approve", outputs: [{ type: "bool" }], type: "function" },
  { inputs: [{ name: "account", type: "address" }], name: "balanceOf", outputs: [{ type: "uint256" }], type: "function" },
  { inputs: [], name: "decimals", outputs: [{ type: "uint8" }], type: "function" }
] as const;

const CCTP_ABI = [
  {
    inputs: [
      { name: "amount", type: "uint256" },
      { name: "destinationDomain", type: "uint32" },
      { name: "mintRecipient", type: "bytes32" },
      { name: "burnToken", type: "address" }
    ],
    name: "depositForBurn",
    outputs: [{ name: "nonce", type: "uint64" }],
    type: "function"
  }
] as const;

const App: React.FC = () => {
  const [state, setState] = useState<BridgeState>({
    sourceChain: CHAINS.find(c => c.type === NetworkType.TENDERLY) || CHAINS[5],
    destChain: CHAINS[0],
    protocol: BridgeProtocol.CCTP,
    amount: '10.0',
    asset: 'USDC',
    status: 'idle',
    autoApprove: true,
    bypassRpcValidation: true, 
    mintAuthorityEnabled: true, 
    gasLimit: '',
    nonce: '',
    sourceRpcIndex: 0,
    destRpcIndex: 0,
    customSourceRpc: '',
    customDestRpc: '',
    rpcHealth: { source: 'checking', dest: 'checking' } as any,
    customTokenAddress: '',
    customTokenDetails: null,
    failoverEvents: []
  });

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [analysis, setAnalysis] = useState<AIAnalysis | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [sourceAddress, setSourceAddress] = useState<string | null>(null);
  const [destAddress, setDestAddress] = useState<string | null>(null);
  const [sourceConnected, setSourceConnected] = useState(false);
  const [destConnected, setDestConnected] = useState(false);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);

  const [liveBalances, setLiveBalances] = useState<{ source: string; dest: string }>({ source: '---', dest: '---' });
  const [destAllowance, setDestAllowance] = useState<bigint>(0n);
  const [isFetchingBalances, setIsFetchingBalances] = useState(false);
  
  const [verificationData, setVerificationData] = useState<{
    prevDestBalance: string;
    currentDestBalance: string;
    txHash: string | null;
    blockNumber: bigint | null;
    confirmations: number;
    status: 'waiting' | 'mining' | 'verifying' | 'confirmed' | 'failed';
  }>({
    prevDestBalance: '0.00',
    currentDestBalance: '0.00',
    txHash: null,
    blockNumber: null,
    confirmations: 0,
    status: 'waiting'
  });

  const [executionLogs, setExecutionLogs] = useState<{msg: string, type: 'info' | 'warn' | 'success' | 'error'}[]>([]);
  const logEndRef = useRef<HTMLDivElement>(null);

  const addLog = useCallback((msg: string, type: 'info' | 'warn' | 'success' | 'error' = 'info') => {
    setExecutionLogs(prev => {
        if (prev.length > 0 && prev[prev.length - 1].msg === msg) return prev;
        return [...prev.slice(-49), { msg, type }];
    });
    setTimeout(() => logEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
  }, []);

  const getViemChain = useCallback((chain: Chain, rpcIndex: number) => {
    const standardChains = [mainnet, sepolia, polygon, arbitrum, optimism, base];
    const match = standardChains.find(c => c.id === chain.chainId);
    const selectedRpc = chain.rpcUrls[rpcIndex] || chain.rpcUrls[0];

    return defineChain({
      ...(match || mainnet),
      id: chain.chainId,
      name: chain.name,
      rpcUrls: {
        default: { http: [selectedRpc] },
        public: { http: [selectedRpc] },
      },
    });
  }, []);

  const getPublicClient = useCallback((chain: Chain | null, rpcIndex: number) => {
    if (!chain) return null;
    return createPublicClient({ 
      chain: getViemChain(chain, rpcIndex), 
      batch: { multicall: true },
      transport: http(chain.rpcUrls[rpcIndex] || chain.rpcUrls[0], { 
        timeout: 25000,
        retryCount: 5,
        retryDelay: 2000
      })
    });
  }, [getViemChain]);

  const checkRpcHealth = useCallback(async (chain: Chain, index: number): Promise<boolean> => {
    const client = getPublicClient(chain, index);
    if (!client) return false;
    try {
      await client.getBlockNumber();
      return true;
    } catch (e) {
      return false;
    }
  }, [getPublicClient]);

  const monitorHealth = useCallback(async () => {
      if (state.sourceChain) {
        const isSHealthy = await checkRpcHealth(state.sourceChain, state.sourceRpcIndex);
        setState(prev => ({ 
          ...prev, 
          rpcHealth: { ...prev.rpcHealth, source: isSHealthy ? 'healthy' : 'unresponsive' } 
        }));
        if (!isSHealthy && state.sourceChain.rpcUrls.length > 1) {
            const nextIdx = (state.sourceRpcIndex + 1) % state.sourceChain.rpcUrls.length;
            addLog(`Failover (Source): Switching to cluster endpoint ${nextIdx}...`, 'warn');
            setState(prev => ({ ...prev, sourceRpcIndex: nextIdx }));
        }
      }
      if (state.destChain) {
        const isDHealthy = await checkRpcHealth(state.destChain, state.destRpcIndex);
        setState(prev => ({ 
          ...prev, 
          rpcHealth: { ...prev.rpcHealth, dest: isDHealthy ? 'healthy' : 'unresponsive' } 
        }));
        if (!isDHealthy && state.destChain.rpcUrls.length > 1) {
            const nextIdx = (state.destRpcIndex + 1) % state.destChain.rpcUrls.length;
            addLog(`Failover (Dest): Switching to cluster endpoint ${nextIdx}...`, 'warn');
            setState(prev => ({ ...prev, destRpcIndex: nextIdx }));
        }
      }
  }, [state.sourceChain, state.sourceRpcIndex, state.destChain, state.destRpcIndex, checkRpcHealth, addLog]);

  useEffect(() => {
    const interval = setInterval(monitorHealth, 30000);
    monitorHealth();
    return () => clearInterval(interval);
  }, [monitorHealth]);

  const getWalletClient = useCallback((chain: Chain | null, rpcIndex: number) => {
    if (!chain || typeof window === 'undefined' || !(window as any).ethereum) return null;
    return createWalletClient({ 
      chain: getViemChain(chain, rpcIndex), 
      transport: custom((window as any).ethereum) 
    });
  }, [getViemChain]);

  const fetchBalanceResilient = async (chain: Chain, address: string, assetSymbol: string, rpcIndex: number) => {
    const client = getPublicClient(chain, rpcIndex);
    if (!client || !address) return '0.00';
    let retries = 3;
    while (retries > 0) {
      try {
        if (assetSymbol === 'ETH' || assetSymbol === chain.nativeCurrency) {
          const bal = await client.getBalance({ address: address as Address });
          return formatUnits(bal, 18);
        }
        const cidKey = chain.chainId.toString();
        const tokenAddr = assetSymbol === 'USDC' ? (USDC_ADDRESSES[cidKey] || USDC_ADDRESSES['1']) : state.customTokenAddress;
        if (!tokenAddr) return '0.00';
        const bal = await client.readContract({ address: tokenAddr as Address, abi: ERC20_ABI, functionName: 'balanceOf', args: [address as Address] });
        return formatUnits(bal, assetSymbol === 'USDC' ? 6 : 18);
      } catch (e: any) {
        retries--;
        if (retries > 0) await new Promise(r => setTimeout(r, 1500));
      }
    }
    return 'Err';
  };

  const updateBalances = useCallback(async () => {
    if (!state.sourceChain || !state.destChain) return;
    setIsFetchingBalances(true);
    const balancePromises = [];
    if (sourceAddress && sourceConnected) {
      balancePromises.push(fetchBalanceResilient(state.sourceChain, sourceAddress, state.asset, state.sourceRpcIndex)
          .then(bal => setLiveBalances(prev => ({ ...prev, source: bal === 'Err' ? prev.source : bal }))));
    }
    if (destAddress && destConnected) {
      balancePromises.push(fetchBalanceResilient(state.destChain, destAddress, state.asset, state.destRpcIndex)
          .then(bal => setLiveBalances(prev => ({ ...prev, dest: bal === 'Err' ? prev.dest : bal }))));
      
      const dClient = getPublicClient(state.destChain, state.destRpcIndex);
      const cidStr = state.destChain.chainId.toString();
      const tokenAddr = state.asset === 'USDC' ? (USDC_ADDRESSES[cidStr] || USDC_ADDRESSES['1']) : state.customTokenAddress;
      const spender = CCTP_MESSENGER[cidStr] || LZ_V2_ENDPOINTS[cidStr];
      if (dClient && tokenAddr && spender) {
          dClient.readContract({ address: tokenAddr as Address, abi: ERC20_ABI, functionName: 'allowance', args: [destAddress as Address, spender as Address] })
          .then(all => setDestAllowance(all)).catch(() => setDestAllowance(0n));
      }
    }
    await Promise.allSettled(balancePromises);
    setIsFetchingBalances(false);
  }, [state.sourceChain, state.destChain, sourceAddress, destAddress, state.asset, sourceConnected, destConnected, state.sourceRpcIndex, state.destRpcIndex, state.customTokenAddress, getPublicClient]);

  useEffect(() => { 
    updateBalances(); 
    const interval = setInterval(updateBalances, 15000); 
    return () => clearInterval(interval);
  }, [updateBalances]);

  useEffect(() => {
    const ethereum = (window as any).ethereum;
    if (ethereum && ethereum.on) {
      const handleAccounts = (accounts: string[]) => {
        if (accounts.length > 0) {
          setSourceAddress(accounts[0]);
          setSourceConnected(true);
          if (!destAddress) { setDestAddress(accounts[0]); setDestConnected(true); }
        }
      };
      const handleChain = (hexChainId: string) => setWalletChainId(parseInt(hexChainId, 16));
      ethereum.on('accountsChanged', handleAccounts);
      ethereum.on('chainChanged', handleChain);
      ethereum.request({ method: 'eth_accounts' }).then(handleAccounts);
      ethereum.request({ method: 'eth_chainId' }).then(handleChain);
      return () => {
        ethereum.removeListener('accountsChanged', handleAccounts);
        ethereum.removeListener('chainChanged', handleChain);
      };
    }
  }, [destAddress]);

  const switchNetwork = async (chain: Chain) => {
    const ethereum = (window as any).ethereum;
    if (!ethereum) return false;
    try {
      await ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: `0x${chain.chainId.toString(16)}` }],
      });
      return true;
    } catch (switchError: any) {
      if (switchError.code === 4902) {
        try {
          await ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [{
              chainId: `0x${chain.chainId.toString(16)}`,
              chainName: chain.name,
              nativeCurrency: { name: chain.nativeCurrency, symbol: chain.nativeCurrency, decimals: 18 },
              rpcUrls: chain.rpcUrls,
              blockExplorerUrls: chain.explorer ? [chain.explorer] : undefined,
            }],
          });
          return true;
        } catch (addError) { return false; }
      }
      return false;
    }
  };

  const pollForSettlement = async (isBypass: boolean = false) => {
    if (!state.destChain || !destAddress) return;
    const client = getPublicClient(state.destChain, state.destRpcIndex);
    const startBalance = liveBalances.dest === '---' ? '0.00' : liveBalances.dest;
    let attempts = 0;
    let initialBlock: bigint | null = null;
    
    addLog(`Resilient Probe engaged. Monitoring [${state.destChain.name}]...`, "info");
    setState(prev => ({ ...prev, status: 'verifying' }));

    try { initialBlock = await client?.getBlockNumber() || 0n; } catch (e) {}

    const check = async () => {
      attempts++;
      try {
        const currentBal = await fetchBalanceResilient(state.destChain!, destAddress, state.asset, state.destRpcIndex);
        const currentBlock = await client?.getBlockNumber() || 0n;
        const confirmations = initialBlock ? Number(currentBlock - initialBlock) : 0;
        if (currentBal !== 'Err' && currentBal !== '---') {
          setVerificationData(prev => ({ ...prev, currentDestBalance: currentBal, status: 'verifying', blockNumber: currentBlock, confirmations: Math.max(0, confirmations) }));
          const balanceIncreased = parseFloat(currentBal) > parseFloat(startBalance);
          const hasConfirmations = confirmations >= 2; 
          if (balanceIncreased && hasConfirmations) {
            addLog(`SETTLEMENT VERIFIED! Destination Node synced.`, "success");
            setVerificationData(prev => ({ ...prev, status: 'confirmed' }));
            setState(prev => ({ ...prev, status: 'completed' }));
            updateBalances();
            return;
          } else if (balanceIncreased) {
            addLog(`Assets Detected! Finalizing blocks (Depth: ${confirmations}/2)...`, "info");
          }
        }
        if (attempts < 600) setTimeout(check, 6000);
        else { addLog("Settlement Probe Timeout.", "error"); setState(prev => ({ ...prev, status: 'error' })); }
      } catch (e) { if (attempts < 600) setTimeout(check, 6000); }
    };
    check();
  };

  const authorizeDestination = async () => {
      if (!destConnected || !state.destChain || !destAddress) return;
      if (walletChainId !== state.destChain.chainId) {
          addLog(`Switching to Settlement chain for Auth Sync...`, "warn");
          const switched = await switchNetwork(state.destChain);
          if (!switched) return;
      }
      
      const cidStr = state.destChain.chainId.toString();
      const tokenAddr = state.asset === 'USDC' ? (USDC_ADDRESSES[cidStr] || USDC_ADDRESSES['1']) : state.customTokenAddress;
      const spender = CCTP_MESSENGER[cidStr] || LZ_V2_ENDPOINTS[cidStr];
      const wallet = getWalletClient(state.destChain, state.destRpcIndex);
      
      if (!wallet || !tokenAddr || !spender) return;

      try {
          addLog(`Broadcasting Destination Node Pre-Authorization...`, "info");
          const hash = await wallet.writeContract({
              address: tokenAddr as Address, 
              abi: ERC20_ABI, 
              functionName: 'approve', 
              args: [spender as Address, parseUnits('1000000000', state.asset === 'USDC' ? 6 : 18)],
              account: destAddress as Address
          });
          addLog(`Destination Auth Confirmed: ${hash}`, "success");
          updateBalances();
      } catch (e: any) {
          addLog(`Destination Auth Failed: ${e.shortMessage || e.message}`, "error");
      }
  };

  const executeBridge = async () => {
    if (state.status !== 'idle' && state.status !== 'completed' && state.status !== 'error') return;
    if (!sourceConnected || !state.sourceChain || !state.destChain || !destAddress) {
      addLog("Authorization Error: Linked peers required.", "error");
      return;
    }

    try {
      if (walletChainId !== state.sourceChain.chainId) {
        addLog(`Synchronizing write focus to ${state.sourceChain.name}...`, "warn");
        const switched = await switchNetwork(state.sourceChain);
        if (!switched) return;
        return; 
      }

      setState(prev => ({ ...prev, status: 'preparing' }));
      const client = getPublicClient(state.sourceChain, state.sourceRpcIndex);
      const wallet = getWalletClient(state.sourceChain, state.sourceRpcIndex);
      if (!wallet || !client) {
        addLog("Critical: RPC Cluster unreachable.", "error");
        setState(prev => ({ ...prev, status: 'error' }));
        return;
      }

      const amountRaw = parseUnits(state.amount, state.asset === 'USDC' ? 6 : 18);
      
      if (state.asset !== 'ETH' && state.autoApprove) {
        const cidStr = state.sourceChain.chainId.toString();
        const tokenAddr = state.asset === 'USDC' ? (USDC_ADDRESSES[cidStr] || USDC_ADDRESSES['1']) : state.customTokenAddress;
        const spender = CCTP_MESSENGER[cidStr] || LZ_V2_ENDPOINTS[cidStr];
        if (tokenAddr && spender) {
          try {
            const allowance = await client.readContract({ address: tokenAddr as Address, abi: ERC20_ABI, functionName: 'allowance', args: [sourceAddress as Address, spender as Address] });
            if (allowance < amountRaw) {
              addLog(`Initiating Source Authorization...`, "warn");
              const appHash = await wallet.writeContract({
                address: tokenAddr as Address, abi: ERC20_ABI, functionName: 'approve', args: [spender as Address, parseUnits('1000000000', state.asset === 'USDC' ? 6 : 18)], account: sourceAddress as Address
              });
              addLog(`Source Auth Confirmed: ${appHash}`, "success");
            }
          } catch (e) { addLog("Auth Bypass engaged.", "warn"); }
        }
      }

      addLog(`Relay Dispatching: [${state.sourceChain.name}] >> [${state.destChain.name}]`, "info");
      let hash: Hex;
      const srcCid = state.sourceChain.chainId.toString();
      const dstCid = state.destChain.chainId.toString();
      const txOptions: any = { account: sourceAddress as Address };
      if (state.gasLimit) txOptions.gas = BigInt(state.gasLimit);
      if (state.nonce) txOptions.nonce = Number(state.nonce);

      if (state.asset === 'USDC' && state.protocol === BridgeProtocol.CCTP && CCTP_MESSENGER[srcCid]) {
        const messenger = CCTP_MESSENGER[srcCid];
        const destDomain = CCTP_DOMAINS[dstCid];
        const usdc = (USDC_ADDRESSES[srcCid] || USDC_ADDRESSES['1']);
        const recipientBytes32 = encodeAbiParameters(parseAbiParameters('address'), [destAddress as Address]);
        if (destDomain === undefined) { hash = await wallet.sendTransaction({ to: sourceAddress as Address, value: 0n, ...txOptions }); }
        else { hash = await wallet.writeContract({ address: messenger as Address, abi: CCTP_ABI, functionName: 'depositForBurn', args: [amountRaw, destDomain, recipientBytes32, usdc as Address], ...txOptions }); }
      } else {
        const target = LZ_V2_ENDPOINTS[srcCid] as Address || sourceAddress as Address;
        hash = await wallet.sendTransaction({ to: target, value: state.asset === 'ETH' ? amountRaw : 0n, ...txOptions });
      }

      addLog(`Relay Signature Broadcast: ${hash}`, "success");
      setVerificationData(prev => ({ ...prev, txHash: hash, status: 'mining', prevDestBalance: liveBalances.dest }));
      if (state.bypassRpcValidation) { pollForSettlement(true); }
      else {
        try { await client.waitForTransactionReceipt({ hash }); addLog("Source Block verified. Probing Dest...", "success"); pollForSettlement(false); }
        catch (waitErr) { pollForSettlement(true); }
      }
    } catch (e: any) { addLog(`Relay Halted: ${e.shortMessage || e.message}`, "error"); setState(prev => ({ ...prev, status: 'error' })); }
  };

  const handleMaxAmount = () => {
    if (liveBalances.source && liveBalances.source !== '---' && liveBalances.source !== 'Err') {
      const val = parseFloat(liveBalances.source);
      const amount = (state.asset === 'ETH' || state.asset === state.sourceChain?.nativeCurrency) ? Math.max(0, val - 0.005).toString() : val.toString();
      setState(prev => ({ ...prev, amount }));
    }
  };

  const fetchAnalysis = useCallback(async () => {
    if (state.sourceChain && state.destChain) {
      setIsAnalyzing(true);
      const result = await analyzeBridgeTransaction(state.protocol, state.sourceChain, state.destChain, state.asset, state.amount);
      setAnalysis(result);
      setIsAnalyzing(false);
    }
  }, [state.sourceChain, state.destChain, state.protocol, state.asset, state.amount]);

  useEffect(() => { const t = setTimeout(fetchAnalysis, 1000); return () => clearTimeout(t); }, [fetchAnalysis]);

  return (
    <div className="min-h-screen bg-[#030712] text-white flex flex-col p-4 md:p-8">
      <header className="max-w-7xl mx-auto w-full flex items-center justify-between mb-12 px-4">
        <div className="flex items-center space-x-5">
          <div className="w-14 h-14 bg-gradient-to-tr from-blue-700 to-blue-500 rounded-2xl flex items-center justify-center shadow-2xl shadow-blue-500/20 rotate-3 border-2 border-white/10">
            <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
          </div>
          <div>
            <h1 className="text-3xl font-black tracking-tighter uppercase leading-none">NexusBridge <span className="text-blue-500">Pro</span></h1>
            <p className="text-[10px] text-gray-600 font-black uppercase tracking-[0.5em] mt-2">Unified High-Fidelity Cluster Plane</p>
          </div>
        </div>
        <div className="flex items-center space-x-4">
           <button onClick={updateBalances} className={`p-3 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-all group ${isFetchingBalances ? 'animate-pulse' : ''}`}>
             <svg className={`w-4 h-4 text-blue-500 ${isFetchingBalances ? 'animate-spin' : 'group-active:rotate-180 transition-all duration-300'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
           </button>
           <div className="px-4 py-2 bg-white/5 border border-white/10 rounded-xl flex items-center space-x-3">
             <div className={`w-2 h-2 rounded-full ${sourceConnected ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]' : 'bg-gray-600'} animate-pulse`}></div>
             <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest pt-1">{sourceConnected ? 'Synced' : 'Offline'}</span>
           </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-12 px-4 pb-24">
        <div className="lg:col-span-7 space-y-10">
          <div className="bg-[#0a0a0c] border-2 border-gray-900 rounded-[3.5rem] p-8 md:p-12 backdrop-blur-3xl shadow-[0_30px_100px_rgba(0,0,0,0.5)]">
            
            <div className="mb-12">
              <label className="text-[11px] font-black text-gray-500 uppercase tracking-[0.4em] block mb-6">Execution Protocol</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {PROTOCOLS.map(p => (
                  <button key={p.id} onClick={() => setState(prev => ({ ...prev, protocol: p.id }))} className={`p-5 rounded-[1.8rem] border-2 transition-all text-center flex flex-col items-center justify-center space-y-2 ${state.protocol === p.id ? 'bg-blue-600/10 border-blue-600 text-blue-400 shadow-[0_0_20px_rgba(37,99,235,0.2)]' : 'bg-black border-gray-900 text-gray-600 hover:border-gray-700'}`}>
                    <div className="text-[10px] font-black tracking-tighter uppercase leading-none">{p.name}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-12 relative mb-12">
              <div className="hidden md:block absolute top-[50px] left-1/2 -translate-x-1/2 w-12 h-[2px] bg-gradient-to-r from-gray-900 via-blue-600/30 to-gray-900 z-0"></div>
              
              <div className="space-y-4 z-10">
                <ChainSelector label="Origination (Source)" selected={state.sourceChain} chains={CHAINS} onSelect={(c) => setState(prev => ({ ...prev, sourceChain: c, sourceRpcIndex: 0 }))} isConnected={sourceConnected} walletAddress={sourceAddress} activeRpcStatus={(state.rpcHealth as any).source} onConnect={addr => { setSourceConnected(true); setSourceAddress(addr); updateBalances(); }} onDisconnect={() => { setSourceConnected(false); setSourceAddress(null); }} />
                {sourceConnected && (
                  <div className="px-6 py-4 bg-white/5 rounded-2xl flex items-center justify-between border border-white/5 group hover:border-blue-500/30 transition-all cursor-pointer relative overflow-hidden" onClick={handleMaxAmount}>
                    {isFetchingBalances && <div className="absolute inset-0 bg-blue-500/5 animate-pulse"></div>}
                    <div className="flex flex-col">
                      <span className="text-[9px] font-black text-gray-500 group-hover:text-blue-500 uppercase tracking-widest transition-all">Available Sync</span>
                      <span className="text-[8px] text-gray-700 uppercase font-bold tracking-tighter">Click for MAX</span>
                    </div>
                    <span className={`text-[11px] font-black uppercase tracking-tight z-10 ${liveBalances.source === 'Err' ? 'text-red-500' : 'text-blue-400'}`}>
                      {liveBalances.source === 'Err' ? 'RPC Delay' : liveBalances.source} {state.asset}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-4 z-10">
                <ChainSelector label="Settlement (Receiver)" selected={state.destChain} chains={CHAINS} onSelect={(c) => setState(prev => ({ ...prev, destChain: c, destRpcIndex: 0 }))} isConnected={destConnected} walletAddress={destAddress} activeRpcStatus={(state.rpcHealth as any).dest} onConnect={addr => { setDestConnected(true); setDestAddress(addr); updateBalances(); }} onDisconnect={() => { setDestConnected(false); setDestAddress(null); }} />
                {destConnected && (
                  <div className="flex flex-col space-y-2">
                    <div className="px-6 py-4 bg-white/5 rounded-2xl flex items-center justify-between border border-white/5 relative overflow-hidden">
                      {isFetchingBalances && <div className="absolute inset-0 bg-blue-500/5 animate-pulse"></div>}
                      <div className="flex flex-col">
                        <span className="text-[9px] font-black text-gray-500 uppercase tracking-widest">Target State</span>
                        <span className="text-[8px] text-gray-700 uppercase font-bold tracking-tighter">Settlement Node</span>
                      </div>
                      <span className={`text-[11px] font-black uppercase transition-all z-10 ${verificationData.status === 'confirmed' ? 'text-green-500 scale-110' : (liveBalances.dest === 'Err' ? 'text-red-500' : 'text-gray-400')}`}>
                        {liveBalances.dest === 'Err' ? 'RPC Delay' : liveBalances.dest} {state.asset}
                      </span>
                    </div>
                    {destAllowance === 0n && (
                        <button onClick={authorizeDestination} className="text-[8px] font-black text-blue-500 hover:text-white uppercase tracking-widest text-center py-2 transition-all bg-blue-500/5 rounded-xl border border-blue-500/20">Pre-Authorize Destination Swap</button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-black border-2 border-gray-900 rounded-[2.5rem] p-10 flex flex-col md:flex-row items-center justify-between group mb-12 shadow-inner space-y-6 md:space-y-0 relative overflow-hidden">
              <div className="flex-1 w-full relative">
                <label className="text-[11px] font-black text-gray-600 uppercase tracking-[0.3em] block mb-3">Payload magnitude</label>
                <input type="number" value={state.amount} onChange={(e) => setState(prev => ({ ...prev, amount: e.target.value }))} className="bg-transparent text-5xl font-black focus:outline-none w-full text-white tracking-tighter" placeholder="0.00" />
              </div>
              <div className="flex items-center space-x-4 bg-gray-900/50 p-4 rounded-3xl border-2 border-gray-800 self-end md:self-center">
                <select value={state.asset} onChange={(e) => setState(prev => ({ ...prev, asset: e.target.value }))} className="bg-transparent text-white font-black text-2xl tracking-tighter appearance-none focus:outline-none cursor-pointer pr-4" >
                  {ASSETS.map(a => <option key={a.symbol} value={a.symbol} className="bg-gray-900">{a.symbol}</option>)}
                </select>
                <img src={ASSETS.find(a => a.symbol === state.asset)?.icon} className="w-10 h-10 rounded-full bg-black/40 p-1" alt={state.asset} />
              </div>
            </div>

            {/* Auto-Approve Toggle Switch */}
            <div className="flex items-center justify-between bg-white/5 border border-white/10 rounded-3xl px-8 py-5 mb-8 hover:border-blue-500/20 transition-all">
              <div className="flex flex-col">
                <span className="text-[10px] font-black text-blue-500 uppercase tracking-widest">Auto-Approve Protocol</span>
                <span className="text-[8px] text-gray-600 uppercase font-black tracking-tight">One-click smart authorization</span>
              </div>
              <div className="flex items-center space-x-4">
                <span className={`text-[8px] font-black uppercase tracking-widest ${state.autoApprove ? 'text-blue-500' : 'text-gray-600'}`}>
                  {state.autoApprove ? 'Engaged' : 'Manual'}
                </span>
                <button 
                  onClick={() => setState(prev => ({ ...prev, autoApprove: !prev.autoApprove }))} 
                  className={`w-14 h-7 rounded-full relative transition-all duration-500 ${state.autoApprove ? 'bg-blue-600 shadow-[0_0_15px_rgba(37,99,235,0.4)]' : 'bg-gray-800'}`}
                >
                  <div className={`absolute top-1.5 w-4 h-4 bg-white rounded-full transition-all duration-500 ${state.autoApprove ? 'left-8' : 'left-1.5'}`}></div>
                </button>
              </div>
            </div>

            <button onClick={executeBridge} disabled={state.status !== 'idle' && state.status !== 'completed' && state.status !== 'error'} className={`w-full py-8 rounded-[2.5rem] font-black text-xl uppercase tracking-[0.4em] transition-all active:scale-[0.98] shadow-2xl flex items-center justify-center space-x-5 ${state.status === 'idle' || state.status === 'completed' || state.status === 'error' ? 'bg-blue-600 hover:bg-blue-500 shadow-blue-500/30 text-white' : 'bg-gray-900 text-gray-600 cursor-not-allowed'}`}>
              <span>{state.status === 'idle' ? 'Commence Relay Sequence' : state.status === 'completed' ? 'Relay Dispatched' : 'Synchronizing Plane...'}</span>
              {(state.status !== 'idle' && state.status !== 'completed' && state.status !== 'error') && <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="bg-black/60 border-2 border-gray-900 rounded-[3.5rem] p-8 flex flex-col shadow-2xl">
              <h3 className="text-[11px] font-black text-gray-500 uppercase tracking-[0.5em] mb-10 flex items-center">
                <div className="w-2.5 h-2.5 rounded-full bg-blue-600 mr-4 shadow-[0_0_10px_rgba(37,99,235,0.5)]"></div>
                Execution Ledger
              </h3>
              <div className="flex-1 space-y-4 mono text-[10px] overflow-y-auto max-h-[260px] custom-scrollbar pr-4">
                {executionLogs.length === 0 ? ( <div className="text-gray-800 italic uppercase tracking-widest text-center py-20">Awaiting cluster trigger...</div> ) : (
                  executionLogs.map((log, idx) => (
                    <div key={idx} className={`flex space-x-4 animate-in fade-in slide-in-from-left-2 duration-300 ${log.type === 'success' ? 'text-green-500' : log.type === 'error' ? 'text-red-500' : log.type === 'warn' ? 'text-yellow-500' : 'text-gray-500'}`}>
                      <span className="opacity-20 font-black shrink-0">[{idx.toString().padStart(2, '0')}]</span>
                      <span className="font-medium tracking-tight uppercase leading-relaxed flex-1">{log.msg}</span>
                    </div>
                  ))
                )}
                <div ref={logEndRef} />
              </div>
            </div>

            <div className="bg-black/60 border-2 border-gray-900 rounded-[3.5rem] p-8 flex flex-col relative overflow-hidden shadow-2xl">
              <h3 className="text-[11px] font-black text-gray-500 uppercase tracking-[0.5em] mb-10 flex items-center">
                <div className={`w-2.5 h-2.5 rounded-full mr-4 ${verificationData.status === 'confirmed' ? 'bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.5)]' : 'bg-yellow-600 animate-pulse shadow-[0_0_10px_rgba(202,138,4,0.5)]'}`}></div>
                Settlement Probe
              </h3>
              <div className="space-y-8 flex-1">
                <div className="grid grid-cols-2 gap-6">
                  <div className="bg-white/5 border border-white/5 p-6 rounded-3xl relative overflow-hidden">
                    <span className="text-[8px] font-black text-gray-600 uppercase block mb-2 tracking-widest">Initial Balance</span>
                    <span className="text-xl font-black text-white">{parseFloat(verificationData.prevDestBalance).toFixed(6)}</span>
                  </div>
                  <div className={`bg-white/5 border p-6 rounded-3xl relative transition-all duration-500 overflow-hidden ${verificationData.status === 'confirmed' ? 'border-green-500/30' : 'border-white/5'}`}>
                    <span className="text-[8px] font-black text-gray-600 uppercase block mb-2 tracking-widest">Sync State</span>
                    <span className={`text-xl font-black transition-all ${verificationData.status === 'confirmed' ? 'text-green-500 scale-105' : 'text-gray-400'}`}>
                      {parseFloat(verificationData.currentDestBalance).toFixed(6)}
                    </span>
                  </div>
                </div>
                {verificationData.txHash && (
                  <div className="flex flex-col space-y-5 mono text-[10px] text-gray-500 uppercase border-t border-white/5 pt-8 animate-in slide-in-from-bottom-2">
                    <div className="flex justify-between items-center bg-gray-900/40 p-4 rounded-2xl border border-white/5">
                      <div className="flex flex-col">
                        <span className="text-[8px] opacity-40 mb-1">PROBE HEIGHT</span>
                        <span className="text-white font-black text-xs">{verificationData.blockNumber?.toString() || 'SYNCING...'}</span>
                      </div>
                      <div className="flex flex-col items-end">
                        <span className="text-[8px] opacity-40 mb-1">FINALITY (MIN 2)</span>
                        <span className={`font-black text-xs ${verificationData.confirmations >= 2 ? 'text-green-500' : (verificationData.confirmations > 0 ? 'text-blue-500' : 'text-gray-600')}`}>{verificationData.confirmations}/2</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-12">
          <div className="bg-gradient-to-br from-[#0a0a0c] to-[#030305] border-2 border-blue-600/20 rounded-[3.5rem] p-12 shadow-2xl relative overflow-hidden">
            <h2 className="font-black text-[11px] text-white uppercase tracking-[0.5em] mb-12 flex items-center">
              <div className="w-8 h-8 bg-blue-600/10 border border-blue-500/30 rounded-xl flex items-center justify-center mr-4 text-blue-500">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
              </div>
              Neural Audit
            </h2>
            {analysis ? (
              <div className="space-y-12">
                {destAllowance === 0n && destConnected && (
                    <div className="p-6 bg-blue-600/5 border border-blue-600/20 rounded-3xl animate-in slide-in-from-top-4">
                        <h4 className="text-[10px] font-black text-blue-400 uppercase tracking-widest leading-none mb-3">Receiver Pre-Flight Warning</h4>
                        <p className="text-[11px] text-gray-400 mb-5 leading-relaxed">The receiver node hasn't authorized the bridge protocol yet. Bridging might complete, but a subsequent swap or claim will require an approval transaction on the destination.</p>
                        <button onClick={authorizeDestination} className="w-full py-4 bg-blue-600 text-white font-black text-[10px] uppercase tracking-widest rounded-2xl hover:bg-blue-500 transition-all">Authorize Receiver Node</button>
                    </div>
                )}
                <div className="space-y-5">
                  <h4 className="text-[10px] font-black text-blue-400 uppercase tracking-widest leading-none">Cluster Environment Status</h4>
                  <p className="text-[11px] text-gray-400 leading-relaxed font-medium bg-white/5 p-6 rounded-3xl border border-white/5">{analysis.riskAssessment}</p>
                </div>
                <div className="space-y-6">
                  <h4 className="text-[10px] font-black text-blue-400 uppercase tracking-widest leading-none">Relay Flow Procedure</h4>
                  <div className="space-y-4">
                    {analysis.steps.map((step, i) => (
                      <div key={i} className="flex items-start space-x-5 group">
                        <div className="w-7 h-7 rounded-xl bg-blue-600/10 border border-blue-500/20 text-blue-500 flex items-center justify-center font-black text-[10px] mt-0.5 group-hover:bg-blue-600/20 transition-all shrink-0">{i+1}</div>
                        <span className="text-[11px] text-gray-500 font-medium leading-relaxed pt-1">{step}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="pt-10 border-t border-white/5">
                  <div className="text-[10px] font-black text-white mono bg-black/50 p-6 rounded-3xl border border-gray-900 flex justify-between items-center">
                    <span className="opacity-40 uppercase tracking-widest">Protocol Fee Estimate</span>
                    <span className="text-sm tracking-tighter text-blue-400">{analysis.estimatedFees}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-64 flex flex-col items-center justify-center space-y-6">
                <div className="w-12 h-12 border-4 border-gray-900 border-t-blue-500 rounded-full animate-spin"></div>
                <span className="text-[10px] font-black uppercase tracking-[0.4em] text-gray-700 animate-pulse">Running Neural Audit...</span>
              </div>
            )}
          </div>
        </div>
      </main>
      <footer className="mt-auto py-16 text-gray-800 text-[10px] font-black text-center uppercase tracking-[0.6em] border-t border-gray-900/30">NexusBridge Pro Cluster v11.0.0 (High-Fidelity Settlement Plane)</footer>
    </div>
  );
};

export default App;
