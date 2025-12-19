
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Chain, NetworkType } from '../types';

interface ChainSelectorProps {
  label: string;
  selected: Chain | null;
  chains: Chain[];
  onSelect: (chain: Chain) => void;
  activeRpcStatus?: 'healthy' | 'unresponsive' | 'checking';
  isConnected?: boolean;
  walletAddress?: string | null;
  onConnect?: (address: string) => void;
  onDisconnect?: () => void;
}

const ChainSelector: React.FC<ChainSelectorProps> = ({ 
  label, 
  selected, 
  chains, 
  onSelect, 
  activeRpcStatus = 'checking',
  isConnected,
  walletAddress,
  onConnect,
  onDisconnect
}) => {
  const [activeFilters, setActiveFilters] = useState<NetworkType[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'browser' | 'mobile' | 'manual'>('browser');
  const [connectionStep, setConnectionStep] = useState<'idle' | 'connecting' | 'error'>('idle');
  const [manualAddress, setManualAddress] = useState('');

  const getProvider = useCallback(() => {
    const ethereum = (window as any).ethereum;
    if (!ethereum) return null;
    if (ethereum.providers && ethereum.providers.length > 0) {
      return ethereum.providers.find((p: any) => p.isMetaMask) || ethereum.providers[0];
    }
    return ethereum;
  }, []);

  useEffect(() => {
    if (isModalOpen && modalTab === 'browser') {
      const provider = getProvider();
      if (!provider) setModalTab('mobile');
    }
  }, [isModalOpen, getProvider]);

  const toggleFilter = (type: NetworkType) => {
    setActiveFilters(prev => 
      prev.includes(type) ? prev.filter(t => t !== type) : [...prev, type]
    );
  };

  const filteredChains = useMemo(() => {
    if (activeFilters.length === 0) return chains;
    return chains.filter(c => activeFilters.includes(c.type));
  }, [chains, activeFilters]);

  const handleInjectedConnect = async (walletId?: string) => {
    setConnectionStep('connecting');
    let provider = getProvider();
    if (walletId && (window as any).ethereum?.providers) {
      provider = (window as any).ethereum.providers.find((p: any) => p[walletId]) || provider;
    }

    if (!provider) {
      alert("Browser wallet not found.");
      setConnectionStep('idle');
      return;
    }

    try {
      const accounts = await provider.request({ method: 'eth_requestAccounts' });
      if (accounts && accounts.length > 0) {
        onConnect?.(accounts[0]);
        setIsModalOpen(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setConnectionStep('idle');
    }
  };

  const handleManualSubmit = () => {
    if (manualAddress.startsWith('0x') && manualAddress.length === 42) {
      onConnect?.(manualAddress);
      setIsModalOpen(false);
    } else {
      alert("Please enter a valid EVM address");
    }
  };

  const getEnvColor = (type: NetworkType) => {
    switch (type) {
      case NetworkType.MAINNET: return 'text-blue-400 border-blue-500/30 bg-blue-500/10';
      case NetworkType.TESTNET: return 'text-yellow-400 border-yellow-500/30 bg-yellow-500/10';
      case NetworkType.TENDERLY: return 'text-purple-400 border-purple-500/30 bg-purple-500/10';
      case NetworkType.FORK: return 'text-green-400 border-green-500/30 bg-green-500/10';
      default: return 'text-gray-400 border-gray-500/30 bg-gray-500/10';
    }
  };

  const getFilterStyle = (type: NetworkType) => {
    const isActive = activeFilters.includes(type);
    if (!isActive) return 'bg-gray-950 border-gray-800 text-gray-500 hover:border-gray-700';
    
    switch (type) {
      case NetworkType.MAINNET: return 'bg-blue-600/20 border-blue-500 text-blue-400 shadow-[0_0_10px_rgba(59,130,246,0.2)]';
      case NetworkType.TESTNET: return 'bg-yellow-600/20 border-yellow-500 text-yellow-400';
      case NetworkType.TENDERLY: return 'bg-purple-600/20 border-purple-500 text-purple-400';
      case NetworkType.FORK: return 'bg-green-600/20 border-green-500 text-green-400';
      default: return 'bg-white/10 border-white text-white';
    }
  };

  return (
    <div className="flex flex-col space-y-4">
      {isModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl animate-in fade-in duration-300">
          <div className="bg-[#0a0a0c] border border-white/10 w-full max-w-[460px] rounded-[3.5rem] overflow-hidden shadow-[0_0_120px_rgba(37,99,235,0.2)] flex flex-col">
            <div className="px-12 py-10 flex items-center justify-between border-b border-white/5">
              <div className="flex flex-col">
                <span className="text-2xl font-black tracking-tighter uppercase text-white">Link Endpoint</span>
                <span className="text-[10px] text-blue-500 font-bold uppercase tracking-[0.3em]">{label}</span>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-500 hover:text-white transition-all p-3 bg-white/5 rounded-full">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-12 flex flex-col">
              <div className="flex p-1.5 bg-white/5 rounded-[1.8rem] mb-10 border border-white/5">
                <button onClick={() => setModalTab('browser')} className={`flex-1 py-3 text-[10px] font-black uppercase tracking-widest rounded-2xl transition-all ${modalTab === 'browser' ? 'bg-white/10 text-white shadow-xl' : 'text-gray-500 hover:text-gray-300'}`}>Extensions</button>
                <button onClick={() => setModalTab('manual')} className={`flex-1 py-3 text-[10px] font-black uppercase tracking-widest rounded-2xl transition-all ${modalTab === 'manual' ? 'bg-white/10 text-white shadow-xl' : 'text-gray-500 hover:text-gray-300'}`}>Manual</button>
              </div>

              {modalTab === 'browser' ? (
                <button onClick={() => handleInjectedConnect()} className="w-full flex items-center p-6 bg-white/5 hover:bg-white/[0.08] border-2 border-white/5 hover:border-blue-600/30 rounded-[2.5rem] transition-all group">
                  <div className="text-left flex-1">
                    <h4 className="text-base font-black text-white uppercase tracking-tight">EIP-1193 Provider</h4>
                    <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Connect via Browser Extension</p>
                  </div>
                </button>
              ) : (
                <div className="space-y-6">
                  <input 
                    type="text" 
                    value={manualAddress}
                    onChange={(e) => setManualAddress(e.target.value)}
                    placeholder="0x..."
                    className="w-full bg-white/5 border-2 border-white/5 rounded-2xl px-6 py-5 text-sm font-bold text-blue-400 focus:outline-none focus:border-blue-600/50 transition-all placeholder:text-gray-700 uppercase"
                  />
                  <button 
                    onClick={handleManualSubmit}
                    className="w-full py-5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black uppercase tracking-[0.2em] shadow-xl transition-all"
                  >
                    Sync Read-Only Peer
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">{label}</label>
          <div className="flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-white/5 border border-white/5">
            <div className={`w-1.5 h-1.5 rounded-full ${
              activeRpcStatus === 'healthy' ? 'bg-green-500 shadow-[0_0_5px_rgba(34,197,94,0.5)]' : 
              activeRpcStatus === 'unresponsive' ? 'bg-red-500 animate-pulse' : 'bg-gray-600 animate-pulse'
            }`}></div>
            <span className={`text-[8px] font-black uppercase tracking-tighter ${
              activeRpcStatus === 'healthy' ? 'text-green-500' : 
              activeRpcStatus === 'unresponsive' ? 'text-red-500' : 'text-gray-500'
            }`}>
              {activeRpcStatus}
            </span>
          </div>
        </div>
        <div className="flex items-center space-x-2">
          {selected && (
            <span className={`text-[8px] font-black px-2 py-0.5 rounded-full border uppercase tracking-wider ${getEnvColor(selected.type)}`}>
              {selected.type === NetworkType.MAINNET ? 'LIVE' : 'SIM'}
            </span>
          )}
          <button 
            onClick={() => isConnected ? onDisconnect?.() : setIsModalOpen(true)}
            className={`flex items-center space-x-2 px-3 py-1 rounded-full border transition-all text-[8px] font-black uppercase tracking-widest ${
              isConnected ? 'bg-blue-600/10 border-blue-500/30 text-blue-500' : 'bg-white border-white text-black hover:bg-gray-100'
            }`}
          >
            <div className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-blue-500 animate-pulse' : 'bg-gray-600'}`}></div>
            <span>{isConnected && walletAddress ? `${walletAddress.substring(0, 4)}...${walletAddress.substring(walletAddress.length - 4)}` : 'Link Peer'}</span>
          </button>
        </div>
      </div>
      
      <div className="flex flex-wrap gap-2 pb-1">
        <button
          onClick={() => setActiveFilters([])}
          className={`px-3 py-1 rounded-lg text-[9px] font-black border transition-all uppercase tracking-widest ${activeFilters.length === 0 ? 'bg-white border-white text-black' : 'bg-gray-950 border-gray-800 text-gray-500'}`}
        >
          All
        </button>
        {Object.values(NetworkType).map((type) => (
          <button
            key={type}
            onClick={() => toggleFilter(type)}
            className={`px-3 py-1 rounded-lg text-[9px] font-black border transition-all uppercase tracking-widest ${getFilterStyle(type)}`}
          >
            {type.replace('Network', '')}
          </button>
        ))}
      </div>

      <div className="relative group">
        <div className={`absolute left-4 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full z-10 border-2 border-gray-950 ${
          activeRpcStatus === 'unresponsive' ? 'bg-red-500 animate-pulse' : 
          activeRpcStatus === 'healthy' ? 'bg-green-500' : 'bg-gray-600'
        }`}></div>
        
        <select
          className="w-full bg-gray-950 border-2 border-gray-900 text-white rounded-2xl pl-10 pr-12 py-4 appearance-none focus:outline-none focus:border-blue-600/50 transition-all cursor-pointer font-bold text-sm shadow-2xl"
          value={selected?.id || ''}
          onChange={(e) => {
            const chain = chains.find(c => c.id === e.target.value);
            if (chain) onSelect(chain);
          }}
        >
          <option value="" disabled>Select Environment...</option>
          {filteredChains.map(chain => (
            <option key={chain.id} value={chain.id} className="bg-gray-950 text-white font-medium py-3">
              {chain.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

export default ChainSelector;
