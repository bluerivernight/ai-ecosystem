import { useEffect, useState } from 'react';

interface BootSplashProps {
  ready: boolean;
  onFinished: () => void;
}

const BOOT_STAGES = [
  { threshold: 18, label: 'Initializing OblivionOS kernel' },
  { threshold: 45, label: 'Mounting 3×2 tactical map sectors' },
  { threshold: 74, label: 'Syncing VisionQuest agent avatars' },
  { threshold: 94, label: 'Arming The Gate & Watchdog heartbeats' },
  { threshold: 100, label: 'OblivionOS online' }
];

export function BootSplash({ ready, onFinished }: BootSplashProps) {
  const [progress, setProgress] = useState(8);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const start = performance.now();
    const minDuration = 1250; // Crisp, smooth SaaS boot choreography

    const timer = window.setInterval(() => {
      const elapsed = performance.now() - start;
      const timeFraction = Math.min(1, elapsed / minDuration);
      setProgress((prev) => {
        const cap = ready ? 100 : 88;
        const target = Math.min(cap, Math.round(10 + timeFraction * 90));
        return Math.max(prev, target);
      });
    }, 32);

    return () => window.clearInterval(timer);
  }, [ready]);

  useEffect(() => {
    if (progress >= 100 && ready && !exiting) {
      const t1 = window.setTimeout(() => setExiting(true), 180);
      const t2 = window.setTimeout(() => onFinished(), 680);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
  }, [progress, ready, exiting, onFinished]);

  const currentStage =
    BOOT_STAGES.find((s) => progress <= s.threshold)?.label || 'OblivionOS online';

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B0807] transition-all duration-500 ease-out ${
        exiting ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Ambient radial lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[540px] h-[540px] rounded-full bg-[radial-gradient(circle,rgba(255,152,56,0.13)_0%,rgba(74,216,255,0.06)_42%,rgba(11,8,7,0)_72%)] animate-oblivion-pulse" />
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(242, 236, 234, 0.45) 1px, transparent 0)',
            backgroundSize: '28px 28px'
          }}
        />
      </div>

      {/* Centered SaaS Emblem & Wordmark */}
      <div className="relative z-10 flex flex-col items-center max-w-sm w-full px-6">
        {/* Precision Orbital Mark */}
        <div className="relative w-16 h-16 mb-6 flex items-center justify-center">
          <svg
            viewBox="0 0 64 64"
            className="w-16 h-16 animate-oblivion-spin"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="32"
              cy="32"
              r="28"
              stroke="url(#obRing1)"
              strokeWidth="1.5"
              strokeDasharray="110 42"
              strokeLinecap="round"
            />
            <defs>
              <linearGradient id="obRing1" x1="4" y1="4" x2="60" y2="60">
                <stop offset="0%" stopColor="#FF9838" />
                <stop offset="55%" stopColor="#4AD8FF" />
                <stop offset="100%" stopColor="#CE4BFF" />
              </linearGradient>
            </defs>
          </svg>
          <svg
            viewBox="0 0 64 64"
            className="w-11 h-11 absolute animate-oblivion-spin-reverse"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="32"
              cy="32"
              r="22"
              stroke="#5BE05E"
              strokeOpacity="0.55"
              strokeWidth="1.2"
              strokeDasharray="50 38"
              strokeLinecap="round"
            />
          </svg>
          <div className="absolute w-3 h-3 rounded-full bg-gradient-to-tr from-[#FF9838] to-[#FFD29D] shadow-[0_0_18px_rgba(255,152,56,0.9)]" />
        </div>

        {/* Crisp Display Wordmark */}
        <h1
          className="text-3xl font-bold tracking-tight text-[#F6F1EE]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Oblivion<span className="text-[#FF9838]">OS</span>
        </h1>
        <p className="mt-1.5 text-[11px] font-mono uppercase tracking-[0.22em] text-[#8E817C]">
          Autonomous Agent Workspace · $0 Local Stack
        </p>

        {/* Smooth Progress Rail */}
        <div className="mt-8 w-full max-w-[260px]">
          <div className="relative h-1.5 w-full rounded-full bg-[#1E1816] border border-[#2F2522] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#FF9838] via-[#4AD8FF] to-[#5BE05E] transition-all duration-150 ease-out relative overflow-hidden"
              style={{ width: `${progress}%` }}
            >
              <div className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent animate-oblivion-shimmer" />
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between text-[11px] font-mono">
            <span className="text-[#A89B95] truncate pr-3">{currentStage}</span>
            <span className="text-[#F2ECEA] tabular-nums shrink-0">{progress}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
