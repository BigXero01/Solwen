'use client';

import { useState, useRef, useEffect } from 'react';
import { agentApi } from '@/lib/api';
import { useSolwenStore } from '@/lib/store';
import { Bot, Send, Zap, ChevronUp, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface Message {
  id: string;
  role: 'user' | 'agent';
  content: string;
  actions?: AgentAction[];
  timestamp: Date;
}

interface AgentAction {
  type: string;
  symbol?: string;
  amountUsd?: number;
  leverage?: number;
  reason: string;
  requiresApproval: boolean;
}

const QUICK_COMMANDS = [
  'Show portfolio summary',
  'Analyze market conditions',
  'What are the best opportunities right now?',
  'Rebalance portfolio equally',
  'Show risk report',
  'Buy $100 of SOL',
  'Open 2x SOL Long $200',
  'Set stop loss on all positions at 5%',
];

interface AgentConsolePanelProps {
  walletId: string;
}

export function AgentConsole({ walletId }: AgentConsolePanelProps) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '0',
      role: 'agent',
      content: `SOLWEN AI TRADING AGENT v1.0 — INITIALIZED

I am Solwen, your autonomous AI portfolio manager. I can:
• Execute spot trades via Jupiter DEX
• Manage perpetual futures via Drift Protocol
• Analyze market conditions in real-time
• Rebalance your portfolio automatically
• Monitor and enforce risk parameters

Type a command or select a quick action below.`,
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { commandHistory, addCommandToHistory, setIsAgentRunning } = useSolwenStore();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = async (command = input.trim()) => {
    if (!command || isLoading) return;

    addCommandToHistory(command);
    setInput('');
    setHistoryIndex(-1);

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: command,
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMessage]);
    setIsLoading(true);
    setIsAgentRunning(true);

    try {
      const response = await agentApi.command(walletId, command);

      const agentMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'agent',
        content: response.message,
        actions: response.actions?.filter((a: AgentAction) => a.type !== 'NONE'),
        timestamp: new Date(),
      };

      setMessages(prev => [...prev, agentMessage]);

      if (response.analysis) {
        setMessages(prev => [...prev, {
          id: (Date.now() + 2).toString(),
          role: 'agent',
          content: `ANALYSIS:\n${response.analysis}`,
          timestamp: new Date(),
        }]);
      }
    } catch (err) {
      const errMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'agent',
        content: `ERROR: ${err instanceof Error ? err.message : 'Command failed'}`,
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errMessage]);
      toast.error('Agent command failed');
    } finally {
      setIsLoading(false);
      setIsAgentRunning(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSubmit();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const newIndex = Math.min(historyIndex + 1, commandHistory.length - 1);
      setHistoryIndex(newIndex);
      if (commandHistory[newIndex]) setInput(commandHistory[newIndex]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const newIndex = Math.max(historyIndex - 1, -1);
      setHistoryIndex(newIndex);
      setInput(newIndex === -1 ? '' : commandHistory[newIndex] || '');
    }
  };

  const handleApproveAction = async (action: AgentAction) => {
    const cmd = buildCommandFromAction(action);
    toast.info(`Executing: ${cmd}`);
    await handleSubmit(cmd);
  };

  const buildCommandFromAction = (action: AgentAction): string => {
    switch (action.type) {
      case 'BUY': return `Buy ${action.symbol} worth $${action.amountUsd}`;
      case 'SELL': return `Sell ${action.symbol} worth $${action.amountUsd}`;
      case 'OPEN_LONG': return `Open ${action.leverage || 1}x long on ${action.symbol} with $${action.amountUsd}`;
      case 'OPEN_SHORT': return `Open ${action.leverage || 1}x short on ${action.symbol} with $${action.amountUsd}`;
      case 'CLOSE_POSITION': return `Close ${action.symbol} position`;
      case 'REBALANCE': return 'Rebalance portfolio';
      default: return action.reason;
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="panel-header">
        <div className="flex items-center gap-2">
          <Bot size={12} className="text-terminal-accent" />
          SOLWEN AI AGENT CONSOLE
        </div>
        <div className="ml-auto flex items-center gap-2">
          {isLoading && <Zap size={10} className="text-terminal-accent animate-pulse" />}
          <span className={cn('text-[10px]', isLoading ? 'text-terminal-accent' : 'text-terminal-green')}>
            {isLoading ? 'PROCESSING' : 'READY'}
          </span>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 font-mono">
        {messages.map(msg => (
          <div key={msg.id} className={cn(
            'text-xs',
            msg.role === 'user' ? 'pl-4 border-l-2 border-terminal-accent' : ''
          )}>
            {msg.role === 'user' ? (
              <div>
                <span className="text-terminal-accent">{'>'} </span>
                <span className="text-terminal-green">{msg.content}</span>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-terminal-accent text-[10px]">SOLWEN</span>
                  <span className="text-terminal-muted text-[10px]">
                    {msg.timestamp.toLocaleTimeString('en-US', { hour12: false })}
                  </span>
                </div>
                <div className="text-terminal-text whitespace-pre-wrap leading-relaxed">
                  {msg.content}
                </div>

                {/* Action buttons */}
                {msg.actions && msg.actions.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <div className="text-terminal-muted text-[10px]">PROPOSED ACTIONS:</div>
                    {msg.actions.map((action, i) => (
                      <div key={i} className="flex items-center justify-between bg-terminal-bg border border-terminal-border rounded p-2">
                        <div>
                          <span className={cn(
                            'text-[10px] font-bold px-1.5 py-0.5 rounded mr-2',
                            action.type === 'BUY' || action.type === 'OPEN_LONG'
                              ? 'bg-terminal-green/20 text-terminal-green'
                              : 'bg-terminal-red/20 text-terminal-red'
                          )}>
                            {action.type}
                          </span>
                          <span className="text-terminal-text text-[10px]">
                            {action.symbol && `${action.symbol} `}
                            {action.amountUsd && `$${action.amountUsd} `}
                            {action.leverage && `${action.leverage}x`}
                          </span>
                          <div className="text-terminal-muted text-[10px] mt-0.5">{action.reason}</div>
                        </div>
                        {action.requiresApproval && (
                          <button
                            onClick={() => handleApproveAction(action)}
                            className="px-2 py-1 bg-terminal-accent text-terminal-bg text-[10px] font-bold rounded hover:opacity-80"
                          >
                            EXECUTE
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {isLoading && (
          <div className="text-xs text-terminal-muted flex items-center gap-2">
            <div className="flex gap-1">
              <div className="w-1 h-1 bg-terminal-accent rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
              <div className="w-1 h-1 bg-terminal-accent rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
              <div className="w-1 h-1 bg-terminal-accent rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
            <span>Solwen is thinking...</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Quick commands */}
      <div className="border-t border-terminal-border p-2">
        <div className="text-[10px] text-terminal-muted mb-1.5">QUICK COMMANDS:</div>
        <div className="flex flex-wrap gap-1">
          {QUICK_COMMANDS.map(cmd => (
            <button
              key={cmd}
              onClick={() => handleSubmit(cmd)}
              disabled={isLoading}
              className="text-[10px] px-2 py-0.5 border border-terminal-border text-terminal-muted rounded hover:border-terminal-accent hover:text-terminal-accent transition-colors disabled:opacity-40"
            >
              {cmd}
            </button>
          ))}
        </div>
      </div>

      {/* Input */}
      <div className="border-t border-terminal-border p-3">
        <div className="flex items-center gap-2 bg-terminal-bg border border-terminal-border rounded px-3 py-2 focus-within:border-terminal-accent transition-colors">
          <span className="text-terminal-accent text-sm">{'>'}</span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Enter command... (↑↓ for history)"
            disabled={isLoading}
            className="terminal-input flex-1 disabled:opacity-50"
            autoFocus
          />
          <div className="flex items-center gap-1 text-terminal-muted">
            <button onClick={() => {
              const newIndex = Math.min(historyIndex + 1, commandHistory.length - 1);
              setHistoryIndex(newIndex);
              if (commandHistory[newIndex]) setInput(commandHistory[newIndex]);
            }}>
              <ChevronUp size={12} />
            </button>
            <button onClick={() => {
              const newIndex = Math.max(historyIndex - 1, -1);
              setHistoryIndex(newIndex);
              setInput(newIndex === -1 ? '' : commandHistory[newIndex] || '');
            }}>
              <ChevronDown size={12} />
            </button>
          </div>
          <button
            onClick={() => handleSubmit()}
            disabled={!input.trim() || isLoading}
            className="text-terminal-accent hover:opacity-70 disabled:opacity-30 transition-opacity"
          >
            <Send size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
