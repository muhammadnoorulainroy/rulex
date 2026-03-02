import { useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import { useWizardStore } from '../../stores/wizardStore';
import { useActions } from '@/shared/hooks/useServices';
import ServiceSelector from '../ServiceSelector';
import DynamicFormFields, { validateConfig } from '../DynamicFormFields';
import ChannelSelect from '../ChannelSelect';
import Button from '@/shared/components/ui/Button';
import Badge from '@/shared/components/ui/Badge';
import Loader from '@/shared/components/feedback/Loader';

export default function StepActions() {
  const { action, trigger, setAction, clearAction, updateActionConfig, prevStep, nextStep } =
    useWizardStore();

  const { data: allActions, isLoading } = useActions();
  const [configErrors, setConfigErrors] = useState({});

  const handleNext = useCallback(() => {
    if (!action) {
      toast.error('Please select an action first');
      return;
    }

    const errors = {};

    // Validate channel selection for actions with channelType metadata
    if (action.channelType) {
      if (!action.actionConfig?.channelId) {
        errors.channelId = 'Please select a channel';
      }
    }

    // Validate other config fields (hidden fields are skipped automatically)
    if (action.configSchema) {
      const schemaErrors = validateConfig(action.configSchema, action.actionConfig, []);
      Object.assign(errors, schemaErrors);
    }

    if (Object.keys(errors).length > 0) {
      setConfigErrors(errors);
      toast.error('Please fill in all required fields');
      return;
    }

    setConfigErrors({});
    nextStep();
  }, [action, nextStep]);

  const handleConfigChange = useCallback(
    (config) => {
      updateActionConfig(config);
      if (Object.keys(configErrors).length > 0) {
        setConfigErrors((prev) => {
          const updated = { ...prev };
          for (const key of Object.keys(config)) {
            if (config[key] !== '' && config[key] !== null && config[key] !== undefined) {
              delete updated[key];
            }
          }
          return updated;
        });
      }
    },
    [updateActionConfig, configErrors]
  );

  const handleClearAction = useCallback(() => {
    clearAction();
    setConfigErrors({});
  }, [clearAction]);

  return (
    <div className="space-y-6">
      {action && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-300">Selected Action</h3>

          <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.04] p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium text-white">{action.actionName}</p>
                <Badge variant="info">{action.serviceName}</Badge>
              </div>

              <button
                type="button"
                onClick={handleClearAction}
                className="shrink-0 rounded-lg p-1 text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-400"
                title="Change action"
              >
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {action.configSchema && (
              <div className="mt-3 border-t border-white/[0.06] pt-3">
                <p className="mb-2 text-xs font-medium text-slate-500">Configuration</p>

                {action.channelType && (
                  <div className="mb-3">
                    <ChannelSelect
                      platform={action.channelType}
                      value={action.actionConfig?.channelId || ''}
                      onChange={(channelId) =>
                        handleConfigChange({ ...action.actionConfig, channelId })
                      }
                      error={configErrors.channelId}
                    />
                  </div>
                )}

                <DynamicFormFields
                  schema={action.configSchema}
                  values={action.actionConfig}
                  onChange={handleConfigChange}
                  hideFields={[]}
                  errors={configErrors}
                  triggerIngredients={trigger?.ingredients || []}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {!action && (
        <div>
          <h3 className="mb-3 text-sm font-semibold text-slate-300">Choose an action</h3>
          <p className="mb-4 text-xs text-slate-500">
            An action defines what happens when the trigger fires.
          </p>

          {isLoading ? (
            <Loader />
          ) : (
            <ServiceSelector items={allActions || []} onSelect={setAction} type="action" />
          )}
        </div>
      )}

      {!action && !isLoading && (
        <p className="text-center text-xs text-amber-400/80">
          You must select an action to continue.
        </p>
      )}

      <div className="flex items-center justify-between border-t border-white/[0.04] pt-4">
        <Button variant="ghost" onClick={prevStep}>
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
          Back
        </Button>

        <Button onClick={handleNext} disabled={!action}>
          Next: Review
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
              d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3"
            />
          </svg>
        </Button>
      </div>
    </div>
  );
}
