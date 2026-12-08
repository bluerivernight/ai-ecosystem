export type ActiveTab = 'map' | 'workspace' | 'skills' | 'guide';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onNewDirective: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'map', label: 'Map' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'skills', label: 'Rooms & Skills' },
  { id: 'guide', label: 'Starter Map' }
];

export function TopBar({ activeTab, onSelectTab, onNewDirective }: TopBarProps) {
  return (
    <header className="h-13 bg-[#120D0C]/95 backdrop-blur-md border-b border-[#2C2320] px-5 flex items-center justify-between gap-6 shrink-0">
      {/* Zone 1: OblivionOS Precision Emblem + Wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('map')}
        className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group cursor-pointer"
      >
        <span className="relative w-5 h-5 flex items-center justify-center">
          <span className="absolute inset-0 rounded-full border border-[#FF9838]/75 group-hover:border-[#4AD8FF] transition-colors" />
          <span className="w-2 h-2 rounded-full bg-[#FF9838] shadow-[0_0_10px_rgba(255,152,56,0.85)]" />
        </span>
        <span
          className="text-[15px] font-bold tracking-tight text-[#F6F1EE]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Oblivion<span className="text-[#FF9838]">OS</span>
        </span>
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav aria-label="Primary navigation" className="flex items-center gap-6">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-3.5 text-xs font-mono uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'text-[#F6F1EE]'
                  : 'text-[#8C807B] hover:text-[#F6F1EE]'
              }`}
            >
              {item.label}
              {active && (
                <span className="absolute left-0 right-0 bottom-0 h-0.5 bg-gradient-to-r from-[#FF9838] to-[#FFB86B]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onNewDirective}
          className="px-3.5 py-1.5 text-xs font-mono font-semibold uppercase tracking-wide text-[#120D0C] bg-[#FF9838] hover:bg-[#FFAE5E] rounded-md shadow-[0_0_16px_rgba(255,152,56,0.22)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          New Directive
        </button>
      </div>
    </header>
  );
}
