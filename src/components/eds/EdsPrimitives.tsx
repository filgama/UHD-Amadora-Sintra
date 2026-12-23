import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Moon,
  Sun,
  User,
  X,
} from 'lucide-react';

export type EdsThemeMode = 'light' | 'dark';

/* ==========================================================================
   EDS Light / Dark Theme Segmented Button Group (Official Side Nav Control)
   ========================================================================== */
interface EdsThemeToggleProps {
  theme: EdsThemeMode;
  onChange: (theme: EdsThemeMode) => void;
  compact?: boolean;
}

export function EdsThemeToggle({ theme, onChange, compact = false }: EdsThemeToggleProps) {
  if (compact) {
    return (
      <button
        type="button"
        onClick={() => onChange(theme === 'light' ? 'dark' : 'light')}
        title={theme === 'light' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
        aria-label={theme === 'light' ? 'Usar tema escuro' : 'Usar tema claro'}
        className="w-9 h-9 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] border border-[var(--eds-border-default)] bg-[var(--eds-background-fill-01)] text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] transition-colors cursor-pointer"
      >
        {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label="Selecionar tema de ecrã"
      className="inline-grid grid-cols-2 w-[92px] h-8 rounded-[var(--eds-shape-small)] border border-[var(--eds-border-default)] bg-[var(--eds-background-fill-01)] overflow-hidden shrink-0"
    >
      <button
        type="button"
        onClick={() => onChange('light')}
        aria-label="Usar tema claro"
        aria-pressed={theme === 'light'}
        title="Tema Claro"
        className={`inline-flex items-center justify-center transition-colors cursor-pointer ${
          theme === 'light'
            ? 'bg-[var(--eds-button-primary)] text-[var(--eds-text-icon-inverse)]'
            : 'bg-transparent text-[var(--eds-text-icon-label)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
        }`}
      >
        <Sun className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => onChange('dark')}
        aria-label="Usar tema escuro"
        aria-pressed={theme === 'dark'}
        title="Tema Escuro"
        className={`inline-flex items-center justify-center border-l border-[var(--eds-border-default)] transition-colors cursor-pointer ${
          theme === 'dark'
            ? 'bg-[var(--eds-button-primary)] text-[var(--eds-text-icon-inverse)]'
            : 'bg-transparent text-[var(--eds-text-icon-label)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
        }`}
      >
        <Moon className="w-4 h-4" />
      </button>
    </div>
  );
}

/* ==========================================================================
   EDS Button (Primary, Secondary, Tertiary, Neutral, Ghost, Danger)
   ========================================================================== */
interface EdsButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'tertiary' | 'neutral' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'touch';
}

export function EdsButton({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: EdsButtonProps) {
  const variantClass = {
    primary: 'eds-btn-primary',
    secondary: 'eds-btn-secondary',
    tertiary: 'eds-btn-tertiary',
    neutral: 'eds-btn-neutral',
    ghost: 'eds-btn-ghost',
    danger: 'eds-btn-danger',
  }[variant];

  const sizeClass = {
    sm: '!min-h-8 !px-3 !py-1 !text-xs',
    md: '!min-h-9 !px-4 !py-1.5 !text-sm',
    touch: '!min-h-[44px] !px-4 !py-2.5 !text-sm',
  }[size];

  return (
    <button
      type={type}
      className={`eds-btn ${variantClass} ${sizeClass} ${className}`}
      {...props}
    />
  );
}

/* ==========================================================================
   EDS Clinical Status Badge (Never hue-only; accessible text & border)
   ========================================================================== */
export type EdsSeverity = 'high' | 'mid' | 'low' | 'success' | 'info' | 'neutral';

interface EdsBadgeProps {
  severity?: EdsSeverity;
  children: React.ReactNode;
  className?: string;
}

const BADGE_STYLES: Record<EdsSeverity, string> = {
  high: 'bg-[var(--eds-status-high-surface)] text-[var(--eds-text-icon-red)] border-[var(--eds-status-high-border)]',
  mid: 'bg-[var(--eds-status-mid-surface)] text-[var(--eds-text-icon-orange)] border-[var(--eds-status-mid-border)]',
  low: 'bg-[var(--eds-status-low-surface)] text-[var(--eds-text-icon-yellow)] border-[var(--eds-status-low-border)]',
  success: 'bg-[var(--eds-status-success-surface)] text-[var(--eds-text-icon-green)] border-[var(--eds-status-success-border)]',
  info: 'bg-[var(--eds-status-info-surface)] text-[var(--eds-text-icon-info)] border-[var(--eds-status-info-border)]',
  neutral: 'bg-[var(--eds-background-fill-03)] text-[var(--eds-text-icon-label)] border-[var(--eds-border-subtle-divider)]',
};

export function EdsBadge({ severity = 'neutral', children, className = '' }: EdsBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold border rounded-[var(--eds-shape-small)] whitespace-nowrap shrink-0 ${BADGE_STYLES[severity]} ${className}`}
    >
      {children}
    </span>
  );
}

/* ==========================================================================
   EDS System Notification (Banner / Alert / Toast)
   ========================================================================== */
interface EdsSystemNotificationProps {
  severity?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children: React.ReactNode;
  onDismiss?: () => void;
  action?: React.ReactNode;
  className?: string;
}

export function EdsSystemNotification({
  severity = 'info',
  title,
  children,
  onDismiss,
  action,
  className = '',
}: EdsSystemNotificationProps) {
  const styles = {
    info: {
      wrap: 'bg-[var(--eds-status-info-surface)] border-[var(--eds-status-info-border)] text-[var(--eds-text-icon-default)]',
      icon: 'text-[var(--eds-text-icon-info)]',
      Icon: Info,
    },
    success: {
      wrap: 'bg-[var(--eds-status-success-surface)] border-[var(--eds-status-success-border)] text-[var(--eds-text-icon-default)]',
      icon: 'text-[var(--eds-text-icon-green)]',
      Icon: CheckCircle2,
    },
    warning: {
      wrap: 'bg-[var(--eds-status-mid-surface)] border-[var(--eds-status-mid-border)] text-[var(--eds-text-icon-default)]',
      icon: 'text-[var(--eds-text-icon-warning-graphic)]',
      Icon: AlertTriangle,
    },
    error: {
      wrap: 'bg-[var(--eds-status-high-surface)] border-[var(--eds-status-high-border)] text-[var(--eds-text-icon-default)]',
      icon: 'text-[var(--eds-text-icon-red)]',
      Icon: AlertCircle,
    },
  }[severity];

  const Icon = styles.Icon;

  return (
    <div
      role={severity === 'error' || severity === 'warning' ? 'alert' : 'status'}
      className={`rounded-[var(--eds-shape-large)] border px-5 py-3 flex ${
        title ? 'items-start' : 'items-center'
      } justify-between gap-3 ${styles.wrap} ${className}`}
    >
      {/* Sem largura para o texto (16rem) e as ações lado a lado, as ações passam para baixo. */}
      <div className={`flex flex-1 flex-wrap ${title ? 'items-start' : 'items-center'} justify-between gap-3 min-w-0`}>
        <div className={`flex flex-[1_1_16rem] ${title ? 'items-start' : 'items-center'} gap-2.5 min-w-0`}>
          <Icon
            className={`w-4 h-4 shrink-0 ${title ? 'mt-0.5' : ''} ${styles.icon}`}
            aria-hidden="true"
          />
          <div className="text-sm leading-5 min-w-0 space-y-0.5">
            {title && <div className="font-semibold text-[var(--eds-text-icon-default)]">{title}</div>}
            <div className="text-[var(--eds-text-icon-default)]">{children}</div>
          </div>
        </div>
        {action && <div className="flex flex-wrap items-center gap-2 max-w-full">{action}</div>}
      </div>
      <div className="flex items-center gap-2 shrink-0 empty:hidden">
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fechar notificação"
            className="w-7 h-7 -mr-1.5 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] text-[var(--eds-text-icon-label)] hover:bg-[var(--eds-state-hovered-alt-neutral)] hover:text-[var(--eds-text-icon-default)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

/* ==========================================================================
   EDS Patient Banner (Official Sequence: Name -> ID -> Sex -> Age -> Context)
   ========================================================================== */
export interface EdsPatientBannerMeta {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}

interface EdsPatientBannerProps {
  nome: string;
  processo: string;
  sexo: 'F' | 'M' | string;
  idade: number;
  diagnostico?: string;
  statusBadge?: React.ReactNode;
  metadata?: EdsPatientBannerMeta[];
  actions?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export function EdsPatientBanner({
  nome,
  processo,
  sexo,
  idade,
  diagnostico,
  statusBadge,
  metadata = [],
  actions,
  compact = false,
  className = '',
}: EdsPatientBannerProps) {
  const sexoExtenso = sexo === 'F' ? 'Feminino' : sexo === 'M' ? 'Masculino' : sexo;

  return (
    <section
      aria-label={`Identificação do doente ${nome}`}
      className={`bg-[var(--eds-background-fill-01)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-large)] ${
        compact ? 'px-5 py-3.5' : 'px-5 py-4'
      } ${className}`}
    >
      {/* Top Row: Patient Name & Diagnosis + Status Badge / Actions */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-[var(--eds-shape-small)] bg-[var(--eds-background-selected)] border border-[var(--eds-border-container-selected)] text-[var(--eds-navigation-active)] flex items-center justify-center shrink-0">
            <User className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold leading-5 text-[var(--eds-text-icon-default)] truncate">
              {nome}
            </div>
            {diagnostico && (
              <div className="text-xs text-[var(--eds-text-icon-label)] truncate mt-0.5">
                {diagnostico}
              </div>
            )}
          </div>
        </div>

        {(statusBadge || actions) && (
          <div className="flex items-center gap-2 shrink-0">
            {statusBadge}
            {actions}
          </div>
        )}
      </div>

      {/* Mandatory EDS Identifying Sequence Strip: ID/Processo -> Sex -> Age -> Context */}
      <dl className="mt-3 pt-3 border-t border-[var(--eds-border-subtle-divider)] flex flex-wrap items-center gap-x-8 gap-y-2">
        <div>
          <dt className="text-[11px] font-semibold text-[var(--eds-text-icon-label)] leading-3.5">
            ID / Processo
          </dt>
          <dd className="text-sm font-semibold font-mono-tabular text-[var(--eds-text-icon-default)] leading-5">
            {processo}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold text-[var(--eds-text-icon-label)] leading-3.5">
            Sexo
          </dt>
          <dd className="text-sm font-semibold text-[var(--eds-text-icon-default)] leading-5">
            {sexoExtenso}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold text-[var(--eds-text-icon-label)] leading-3.5">
            Idade
          </dt>
          <dd className="text-sm font-semibold tabular-nums text-[var(--eds-text-icon-default)] leading-5">
            {idade} anos
          </dd>
        </div>
        {metadata.map((item) => (
          <div key={item.label}>
            <dt className="text-[11px] font-semibold text-[var(--eds-text-icon-label)] leading-3.5">
              {item.label}
            </dt>
            <dd
              className={`text-sm font-semibold text-[var(--eds-text-icon-default)] leading-5 ${
                item.mono ? 'font-mono-tabular' : ''
              }`}
            >
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ==========================================================================
   EDS Key-Value Pair
   ========================================================================== */
interface EdsKeyValueProps {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  className?: string;
}

export function EdsKeyValue({ label, value, mono = false, className = '' }: EdsKeyValueProps) {
  return (
    <div className={className}>
      <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">{label}</div>
      <div
        className={`text-sm font-semibold text-[var(--eds-text-icon-default)] mt-0.5 ${
          mono ? 'font-mono-tabular' : ''
        }`}
      >
        {value}
      </div>
    </div>
  );
}

/* ==========================================================================
   EDS Underline Tabs
   ========================================================================== */
export interface EdsTabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number;
}

interface EdsTabsProps<T extends string = string> {
  tabs: EdsTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  className?: string;
}

export function EdsTabs<T extends string = string>({
  tabs,
  activeId,
  onChange,
  ariaLabel = 'Secções',
  className = '',
}: EdsTabsProps<T>) {
  const listaRef = useRef<HTMLDivElement>(null);
  // Em ecrãs estreitos a lista desliza: o separador escolhido tem de ficar à vista.
  useEffect(() => {
    const lista = listaRef.current;
    const ativo = lista?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!lista || !ativo) return;
    const l = lista.getBoundingClientRect();
    const a = ativo.getBoundingClientRect();
    if (a.left < l.left) lista.scrollLeft -= l.left - a.left;
    else if (a.right > l.right) lista.scrollLeft += a.right - l.right;
  }, [activeId]);

  return (
    <div
      ref={listaRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`flex items-center gap-1 border-b border-[var(--eds-border-subtle-divider)] overflow-x-auto ${className}`}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`relative px-5 py-3 text-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              active
                ? 'font-semibold text-[var(--eds-navigation-active)]'
                : 'font-normal text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span className="ml-1.5 font-mono-tabular text-xs opacity-80">({tab.count})</span>
            )}
            {active && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--eds-navigation-active)]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
