/**
 * Edit Rule Page
 * Loads existing rule and presents a form for editing
 */

import { useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ROUTES } from '@/shared/lib/constants';
import { useRule } from '@/features/rules/hooks/useRules';
import { useUpdateRule } from '@/features/rules/hooks/useRuleMutations';
import { useWizardStore } from '@/features/rules/stores/wizardStore';
import { useTriggers, useActions } from '@/shared/hooks/useServices';
import Stepper from '@/shared/components/ui/Stepper';
import StepBasics from '@/features/rules/components/wizard/StepBasics';
import StepTriggers from '@/features/rules/components/wizard/StepTriggers';
import StepActions from '@/features/rules/components/wizard/StepActions';
import StepReview from '@/features/rules/components/wizard/StepReview';
import { PageLoader } from '@/shared/components/feedback/Loader';
import ErrorMessage from '@/shared/components/feedback/ErrorMessage';
import Button from '@/shared/components/ui/Button';

const WIZARD_STEPS = [
  { id: 'basics', label: 'Details' },
  { id: 'triggers', label: 'Triggers' },
  { id: 'actions', label: 'Actions' },
  { id: 'review', label: 'Review' },
];

export default function EditRulePage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const { data: rule, isLoading, isError, error, refetch } = useRule(id);
  const { data: triggers } = useTriggers();
  const { data: actions } = useActions();
  const updateMutation = useUpdateRule();

  const step = useWizardStore((s) => s.step);
  const getPayload = useWizardStore((s) => s.getPayload);
  const reset = useWizardStore((s) => s.reset);
  const setBasics = useWizardStore((s) => s.setBasics);
  const setTriggerDirect = useWizardStore((s) => s.setTrigger);
  const setActionDirect = useWizardStore((s) => s.setAction);
  const updateTriggerConfig = useWizardStore((s) => s.updateTriggerConfig);
  const updateActionConfig = useWizardStore((s) => s.updateActionConfig);
  const updateEnrichment = useWizardStore((s) => s.updateEnrichment);

  // Pre-populate wizard when rule data loads
  useEffect(() => {
    if (!rule || !triggers || !actions) return;

    // Set basic info
    setBasics({
      ruleName: rule.ruleName,
      description: rule.description || '',
      priority: rule.priority || 0,
      isActive: rule.isActive,
    });

    // Set trigger if exists
    if (rule.triggers?.length > 0) {
      const ruleTrigger = rule.triggers[0];
      // Match by database ID or by registry ID (stored in triggerName)
      const triggerDef = triggers.find(
        (t) => t.dbId === ruleTrigger.triggerId || t.id === ruleTrigger.trigger?.triggerName
      );

      if (triggerDef) {
        setTriggerDirect(triggerDef);
        // Merge saved config with the trigger's config
        if (ruleTrigger.triggerConfig) {
          // Extract enrichment from config if it exists
          const { enrichment, ...otherConfig } = ruleTrigger.triggerConfig;
          updateTriggerConfig(otherConfig);

          // Restore enrichment
          if (enrichment) {
            updateEnrichment(enrichment);
          }
        }
      }
    }

    // Set action if exists
    if (rule.actions?.length > 0) {
      const ruleAction = rule.actions[0];
      // Match by database ID or by registry ID (stored in actionName)
      const actionDef = actions.find(
        (a) => a.dbId === ruleAction.actionId || a.id === ruleAction.action?.actionName
      );

      if (actionDef) {
        setActionDirect(actionDef);
        // Merge saved config with the action's config
        if (ruleAction.actionConfig) {
          updateActionConfig(ruleAction.actionConfig);
        }
      }
    }
  }, [
    rule,
    triggers,
    actions,
    setBasics,
    setTriggerDirect,
    setActionDirect,
    updateTriggerConfig,
    updateActionConfig,
    updateEnrichment,
  ]);

  // Cleanup on unmount
  useEffect(() => {
    return () => reset();
  }, [reset]);

  const handleSubmit = () => {
    const payload = getPayload();
    updateMutation.mutate(
      { id, data: payload },
      {
        onSuccess: () => {
          reset();
          navigate(ROUTES.RULES);
        },
      }
    );
  };

  // Loading state
  if (isLoading) {
    return <PageLoader message="Loading rule..." />;
  }

  // Error state
  if (isError) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Link to={ROUTES.RULES}>
            <Button variant="ghost" size="sm">
              <svg
                className="h-4 w-4 mr-1"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18"
                />
              </svg>
              Back to Rules
            </Button>
          </Link>
        </div>
        <ErrorMessage message={error?.message || 'Failed to load rule'} onRetry={refetch} />
      </div>
    );
  }

  // Not found
  if (!rule) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Link to={ROUTES.RULES}>
            <Button variant="ghost" size="sm">
              <svg
                className="h-4 w-4 mr-1"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18"
                />
              </svg>
              Back to Rules
            </Button>
          </Link>
        </div>
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-8 text-center">
          <p className="text-slate-400">Rule not found</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <Link to={ROUTES.RULES}>
              <Button variant="ghost" size="sm">
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18"
                  />
                </svg>
              </Button>
            </Link>
            <h1 className="text-2xl font-bold text-white">Edit Rule</h1>
          </div>
          <p className="text-sm text-slate-500 ml-11">
            Modify the rule settings, triggers, and actions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
              rule.isActive
                ? 'bg-emerald-500/10 text-emerald-400'
                : 'bg-slate-500/10 text-slate-400'
            }`}
          >
            {rule.isActive ? 'Active' : 'Inactive'}
          </span>
        </div>
      </div>

      {/* Stepper */}
      <Stepper steps={WIZARD_STEPS} currentStep={step} />

      {/* Step content */}
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 sm:p-6">
        {step === 0 && <StepBasics />}
        {step === 1 && <StepTriggers />}
        {step === 2 && <StepActions />}
        {step === 3 && (
          <StepReview
            onSubmit={handleSubmit}
            isSubmitting={updateMutation.isPending}
            submitLabel="Save Changes"
          />
        )}
      </div>
    </div>
  );
}
