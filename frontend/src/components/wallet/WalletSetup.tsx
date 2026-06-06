'use client';

import { useState } from 'react';
import { walletApi } from '@/lib/api';
import { toast } from 'sonner';
import { Key, Download, Upload, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

interface WalletSetupProps {
  onComplete: (walletId: string) => void;
}

type Tab = 'generate' | 'import-seed' | 'import-key';

export function WalletSetup({ onComplete }: WalletSetupProps) {
  const [tab, setTab] = useState<Tab>('generate');
  const [name, setName] = useState('My Wallet');
  const [seedPhrase, setSeedPhrase] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [showSeed, setShowSeed] = useState(false);
  const [generatedSeed, setGeneratedSeed] = useState('');
  const [generatedWalletId, setGeneratedWalletId] = useState('');

  const handleGenerate = async () => {
    if (!name.trim()) return toast.error('Enter a wallet name');
    setLoading(true);
    try {
      const result = await walletApi.generate(name.trim());
      setGeneratedSeed(result.seedPhrase);
      setGeneratedWalletId(result.id);
      toast.success('Wallet generated! Save your seed phrase.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate wallet');
    } finally {
      setLoading(false);
    }
  };

  const handleImportSeed = async () => {
    if (!name.trim()) return toast.error('Enter a wallet name');
    if (!seedPhrase.trim()) return toast.error('Enter seed phrase');
    setLoading(true);
    try {
      const result = await walletApi.importSeed(name.trim(), seedPhrase.trim());
      toast.success('Wallet imported successfully');
      onComplete(result.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import wallet');
    } finally {
      setLoading(false);
    }
  };

  const handleImportKey = async () => {
    if (!name.trim()) return toast.error('Enter a wallet name');
    if (!privateKey.trim()) return toast.error('Enter private key');
    setLoading(true);
    try {
      const result = await walletApi.importKey(name.trim(), privateKey.trim());
      toast.success('Wallet imported successfully');
      onComplete(result.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import wallet');
    } finally {
      setLoading(false);
    }
  };

  const TABS = [
    { id: 'generate' as Tab, label: 'GENERATE', icon: Key },
    { id: 'import-seed' as Tab, label: 'IMPORT SEED', icon: Download },
    { id: 'import-key' as Tab, label: 'IMPORT KEY', icon: Upload },
  ];

  return (
    <div className="w-full max-w-lg panel-border rounded-lg overflow-hidden">
      {/* Header */}
      <div className="panel-header">
        <div className="w-2 h-2 bg-terminal-accent rounded-full" style={{ boxShadow: '0 0 6px #00d4ff' }} />
        SOLWEN — WALLET SETUP
      </div>

      {/* ASCII art */}
      <div className="bg-terminal-bg p-4 text-center">
        <pre className="text-terminal-accent text-xs terminal-glow leading-tight">
{`  ███████╗ ██████╗ ██╗     ██╗    ██╗███████╗███╗   ██╗
  ██╔════╝██╔═══██╗██║     ██║    ██║██╔════╝████╗  ██║
  ███████╗██║   ██║██║     ██║ █╗ ██║█████╗  ██╔██╗ ██║
  ╚════██║██║   ██║██║     ██║███╗██║██╔══╝  ██║╚██╗██║
  ███████║╚██████╔╝███████╗╚███╔███╔╝███████╗██║ ╚████║
  ╚══════╝ ╚═════╝ ╚══════╝ ╚══╝╚══╝ ╚══════╝╚═╝  ╚═══╝`}
        </pre>
        <p className="text-terminal-muted text-xs mt-2">Autonomous AI Trading Platform for Solana</p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-terminal-border">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn(
              'flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-bold tracking-wider transition-colors',
              tab === id
                ? 'text-terminal-accent border-b-2 border-terminal-accent bg-terminal-bg'
                : 'text-terminal-muted hover:text-terminal-text'
            )}
          >
            <Icon size={12} />
            {label}
          </button>
        ))}
      </div>

      <div className="p-6 space-y-4">
        {/* Wallet Name */}
        <div>
          <label className="text-xs text-terminal-muted mb-1 block">WALLET NAME</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full bg-terminal-bg border border-terminal-border rounded px-3 py-2 text-sm text-terminal-text font-mono focus:border-terminal-accent focus:outline-none"
            placeholder="My Trading Wallet"
          />
        </div>

        {/* Generate Tab */}
        {tab === 'generate' && (
          <div className="space-y-4">
            {!generatedSeed ? (
              <button
                onClick={handleGenerate}
                disabled={loading}
                className="w-full py-3 bg-terminal-accent text-terminal-bg font-bold text-sm rounded hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {loading ? 'GENERATING...' : 'GENERATE NEW WALLET'}
              </button>
            ) : (
              <div className="space-y-4">
                <div className="bg-terminal-bg border border-terminal-yellow rounded p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-terminal-yellow text-xs font-bold">⚠ SEED PHRASE — SAVE SECURELY</span>
                    <button onClick={() => setShowSeed(!showSeed)} className="text-terminal-muted hover:text-terminal-text">
                      {showSeed ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  {showSeed ? (
                    <div className="grid grid-cols-3 gap-2 mt-3">
                      {generatedSeed.split(' ').map((word, i) => (
                        <div key={i} className="flex items-center gap-1 text-xs">
                          <span className="text-terminal-muted w-4">{i + 1}.</span>
                          <span className="text-terminal-text">{word}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-terminal-muted text-xs">Click eye to reveal. Never share this!</div>
                  )}
                </div>

                <div className="text-xs text-terminal-muted bg-terminal-bg border border-terminal-border rounded p-3">
                  This is your ONLY chance to save your seed phrase. It cannot be recovered if lost.
                </div>

                <button
                  onClick={() => onComplete(generatedWalletId)}
                  className="w-full py-3 bg-terminal-green text-terminal-bg font-bold text-sm rounded hover:opacity-90 transition-opacity"
                >
                  I&apos;VE SAVED MY SEED PHRASE — CONTINUE
                </button>
              </div>
            )}
          </div>
        )}

        {/* Import Seed Tab */}
        {tab === 'import-seed' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs text-terminal-muted mb-1 block">SEED PHRASE (12 or 24 words)</label>
              <textarea
                value={seedPhrase}
                onChange={e => setSeedPhrase(e.target.value)}
                rows={3}
                className="w-full bg-terminal-bg border border-terminal-border rounded px-3 py-2 text-sm text-terminal-text font-mono focus:border-terminal-accent focus:outline-none resize-none"
                placeholder="word1 word2 word3 ..."
              />
            </div>
            <button
              onClick={handleImportSeed}
              disabled={loading}
              className="w-full py-3 bg-terminal-accent text-terminal-bg font-bold text-sm rounded hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {loading ? 'IMPORTING...' : 'IMPORT FROM SEED PHRASE'}
            </button>
          </div>
        )}

        {/* Import Key Tab */}
        {tab === 'import-key' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs text-terminal-muted mb-1 block">PRIVATE KEY (Base58)</label>
              <input
                type="password"
                value={privateKey}
                onChange={e => setPrivateKey(e.target.value)}
                className="w-full bg-terminal-bg border border-terminal-border rounded px-3 py-2 text-sm text-terminal-text font-mono focus:border-terminal-accent focus:outline-none"
                placeholder="Enter base58 private key..."
              />
            </div>
            <button
              onClick={handleImportKey}
              disabled={loading}
              className="w-full py-3 bg-terminal-accent text-terminal-bg font-bold text-sm rounded hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {loading ? 'IMPORTING...' : 'IMPORT FROM PRIVATE KEY'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
