import type { LucideIcon } from 'lucide-react';
import { ArrowRight, Layers } from 'lucide-react';
import { Badge } from './Badge';
import { LinkButton } from './Button';

interface PhasePlaceholderPageProps {
  title: string;
  description: string;
  phase: string;
  icon: LucideIcon;
  plannedFeatures: string[];
  primaryCta?: { label: string; to: string };
}

export function PhasePlaceholderPage({
  title,
  description,
  phase,
  icon: Icon,
  plannedFeatures,
  primaryCta = { label: 'Back to Landing', to: '/' },
}: PhasePlaceholderPageProps) {
  return (
    <div className="mx-auto max-w-4xl py-6 sm:py-10">
      <div className="glass-panel relative overflow-hidden rounded-3xl p-6 sm:p-10">
        <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-sky-500/15 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Badge variant="violet">
              <Layers className="h-3.5 w-3.5" />
              {phase}
            </Badge>
            <Badge variant="slate">Route Active in Phase 1</Badge>
          </div>

          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600/30 to-sky-500/20 border border-white/10 text-violet-300">
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {title}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                {description}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#080c19]/70 p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Scheduled Implementation Scope
            </h2>
            <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {plannedFeatures.map((feature) => (
                <li
                  key={feature}
                  className="flex items-center gap-2.5 text-sm text-slate-200"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gradient-to-r from-violet-400 to-sky-400" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <LinkButton to={primaryCta.to} variant="primary" size="md">
              {primaryCta.label}
              <ArrowRight className="h-4 w-4" />
            </LinkButton>
            <LinkButton to="/home" variant="secondary" size="md">
              Home Dashboard
            </LinkButton>
          </div>
        </div>
      </div>
    </div>
  );
}
