import { useCallback } from 'react';
import toast from 'react-hot-toast';
import { useWizardStore, getSchemaHiddenFields } from '../../stores/wizardStore';
import Badge from '@/shared/components/ui/Badge';
import Button from '@/shared/components/ui/Button';

export default function StepReview({ onSubmit, isSubmitting, submitLabel = 'Create Rule' }) {
  const { ruleName, description, priority, isActive, trigger, action, prevStep, goToStep } =
    useWizardStore();

  const handleSubmit = useCallback(() => {
    if (!ruleName || ruleName.trim().length < 3) {
      toast.error('Rule name is required (at least 3 characters)');
      goToStep(0);
      return;
    }
    if (!trigger) {
      toast.error('Please select a trigger');
      goToStep(1);
      return;
    }
    if (!action) {
      toast.error('Please select an action');
      goToStep(2);
      return;
    }

    onSubmit();
  }, [ruleName, trigger, action, onSubmit, goToStep]);

  return (
    <div className="space-y-6">
      <Section
        title="Rule Details"
        onEdit={() => goToStep(0)}
        editLabel="Edit details"
      >
        <Row label="Name" value={ruleName} />
        {description && <Row label="Description" value={description} />}
        <Row label="Priority" value={priority} />
        <Row
          label="Status"
          value={
            <Badge variant={isActive ? 'success' : 'neutral'}>
              {isActive ? 'Active' : 'Inactive'}
            </Badge>
          }
        />
      </Section>

      <Section
        title="When this happens (Trigger)"
        onEdit={() => goToStep(1)}
        editLabel="Change trigger"
      >
        {trigger ? (
          <div className="flex items-start gap-3 rounded-lg bg-emerald-500/[0.04] px-3 py-2.5">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-500/10 text-[10px] font-bold text-emerald-400">
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
              </svg>
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-white">{trigger.triggerName}</span>
                <Badge variant="info">{trigger.serviceName}</Badge>
              </div>
              {Object.keys(trigger.triggerConfig).length > 0 && (
                <ConfigSummary config={trigger.triggerConfig} schema={trigger.configSchema} />
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-red-400">No trigger selected</p>
        )}
      </Section>

      <Section
        title="Then do this (Action)"
        onEdit={() => goToStep(2)}
        editLabel="Change action"
      >
        {action ? (
          <div className="flex items-start gap-3 rounded-lg bg-sky-500/[0.04] px-3 py-2.5">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-sky-500/10 text-[10px] font-bold text-sky-400">
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.986V5.653z" />
              </svg>
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-white">{action.actionName}</span>
                <Badge variant="info">{action.serviceName}</Badge>
              </div>
              {Object.keys(action.actionConfig).length > 0 && (
                <ConfigSummary config={action.actionConfig} schema={action.configSchema} />
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-red-400">No action selected</p>
        )}
      </Section>

      <div className="flex items-center justify-between border-t border-white/[0.04] pt-4">
        <Button variant="ghost" onClick={prevStep} disabled={isSubmitting}>
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
          </svg>
          Back
        </Button>

        <Button onClick={handleSubmit} loading={isSubmitting}>
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}

function Section({ title, children, onEdit, editLabel }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-300">{title}</h3>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="text-xs font-medium text-emerald-400 transition-colors hover:text-emerald-300"
          >
            {editLabel || 'Edit'}
          </button>
        )}
      </div>
      <div className="space-y-1.5 p-4">{children}</div>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-white">{value}</span>
    </div>
  );
}

function ConfigSummary({ config, schema }) {
  const hidden = new Set(getSchemaHiddenFields(schema));
  hidden.add('enrichment');

  const entries = Object.entries(config)
    .filter(([k, v]) => v !== '' && v !== null && v !== undefined && !hidden.has(k))
    .map(([k, v]) => {
      if (v && typeof v === 'object') {
        if (v.name) return `${k}: ${v.name}`;
        if (v.lat !== undefined) return `${k}: ${v.lat}, ${v.lng}`;
        return `${k}: (configured)`;
      }
      const str = String(v);
      return `${k}: ${str.length > 50 ? str.slice(0, 47) + '...' : str}`;
    });

  if (entries.length === 0) return null;

  return (
    <p className="mt-1 text-xs text-slate-500">
      {entries.join(', ')}
    </p>
  );
}
