import { IconCheckCircle, IconChart, IconShield } from './Icons';

export type TabKey = 'attendance' | 'stats' | 'admin';

const TABS: { key: TabKey; label: string; Icon: typeof IconCheckCircle }[] = [
  { key: 'attendance', label: '출석', Icon: IconCheckCircle },
  { key: 'stats', label: '통계', Icon: IconChart },
  { key: 'admin', label: '관리자', Icon: IconShield },
];

interface BottomTabsProps {
  active: TabKey;
  onChange: (tab: TabKey) => void;
}

export function BottomTabs({ active, onChange }: BottomTabsProps) {
  return (
    <nav className="bottom-tabs" aria-label="주요 메뉴">
      {TABS.map(({ key, label, Icon }) => {
        const isActive = active === key;
        return (
          <button
            key={key}
            type="button"
            className={`tab-btn ${isActive ? 'is-active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onChange(key)}
          >
            <Icon width={22} height={22} />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
