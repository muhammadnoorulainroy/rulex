// Wizard store - multi-step rule creation state
// All service-specific behavior is now driven by metadata from the backend,
// not hardcoded in the frontend.

import { create } from 'zustand';

const AUTO_CONFIG = {
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
};

function prefillFromSchema(schema, overrides = {}) {
  const config = { ...overrides };
  if (!schema?.properties) return config;

  for (const [key, prop] of Object.entries(schema.properties)) {
    if (key in config) continue;

    if (prop.default !== undefined) {
      config[key] = prop.default;
    } else if (prop.placeholder && prop.type === 'string') {
      config[key] = prop.placeholder;
    }
  }
  return config;
}

const DEFAULT_MESSAGE = 'Rule triggered at {{timestamp}}';

function buildActionOverrides(actionSchema, trigger) {
  const overrides = {};
  if (!trigger || !actionSchema?.properties) return overrides;

  const template = trigger.defaultTemplate || DEFAULT_MESSAGE;

  if (actionSchema.properties.message) {
    overrides.message = template;
  }

  if (actionSchema.properties.subject) {
    const triggerLabel = trigger.triggerName || 'Rule';
    overrides.subject = `${triggerLabel} alert from RuleX`;
  }
  if (actionSchema.properties.body) {
    overrides.body = template;
  }

  return overrides;
}

/**
 * Collect field keys marked as hidden in the configSchema.
 * Used by validation and hideFields computation.
 */
export function getSchemaHiddenFields(schema) {
  if (!schema?.properties) return [];
  return Object.entries(schema.properties)
    .filter(([_, prop]) => prop.hidden)
    .map(([key]) => key);
}

const INITIAL_STATE = {
  step: 0,
  ruleName: '',
  description: '',
  priority: 0,
  isActive: true,
  trigger: null,
  action: null,
};

export const useWizardStore = create((set, get) => ({
  ...INITIAL_STATE,

  nextStep: () => set((s) => ({ step: Math.min(s.step + 1, 3) })),
  prevStep: () => set((s) => ({ step: Math.max(s.step - 1, 0) })),
  goToStep: (step) => set({ step }),

  setBasics: (data) =>
    set({
      ruleName: data.ruleName,
      description: data.description ?? '',
      priority: data.priority ?? 0,
      isActive: data.isActive ?? true,
    }),

  setTrigger: (trigger) => {
    const overrides = {};
    if (trigger.autoOperator) {
      overrides.operator = trigger.autoOperator;
    }
    const initialConfig = prefillFromSchema(trigger.configSchema, overrides);

    const triggerState = {
      triggerId: trigger.dbId || trigger.id,
      registryId: trigger.id,
      triggerName: trigger.name,
      serviceName: trigger.serviceName,
      serviceId: trigger.serviceId,
      configSchema: trigger.configSchema,
      triggerConfig: initialConfig,
      logicalOperator: 'AND',
      triggerOrder: 0,
      ingredients: trigger.ingredients || [],
      enrichment: null,
      // Metadata from service definition
      defaultTemplate: trigger.defaultTemplate || null,
      autoOperator: trigger.autoOperator || null,
      requiresLocation: trigger.requiresLocation || false,
      supportsEnrichment: trigger.supportsEnrichment || false,
    };

    set({ trigger: triggerState });
  },

  clearTrigger: () => set({ trigger: null }),

  updateTriggerConfig: (config) =>
    set((s) => ({
      trigger: s.trigger
        ? { ...s.trigger, triggerConfig: { ...s.trigger.triggerConfig, ...config } }
        : null,
    })),

  updateEnrichment: (enrichment) =>
    set((s) => {
      if (!s.trigger) return {};

      let dynamicIngredients = [...(s.trigger.ingredients || [])];

      if (enrichment?.sensor?.enabled) {
        dynamicIngredients = [
          ...dynamicIngredients,
          'roomTemperature',
          'roomHumidity',
          'roomPresence',
          'roomZone',
          'roomDeviceId',
        ];
      }

      if (enrichment?.weather?.enabled) {
        dynamicIngredients = [
          ...dynamicIngredients,
          'temperature',
          'humidity',
          'feelsLike',
          'tempMin',
          'tempMax',
          'pressure',
          'windSpeed',
          'windDirection',
          'visibility',
          'clouds',
          'condition',
          'conditionDetail',
          'location',
        ];
      }

      dynamicIngredients = [...new Set(dynamicIngredients)];

      return {
        trigger: {
          ...s.trigger,
          enrichment,
          ingredients: dynamicIngredients,
        },
      };
    }),

  setAction: (action) => {
    const trigger = get().trigger;
    const smartOverrides = buildActionOverrides(action.configSchema, trigger);
    const initialConfig = prefillFromSchema(action.configSchema, smartOverrides);

    set({
      action: {
        actionId: action.dbId || action.id,
        registryId: action.id,
        actionName: action.name,
        serviceName: action.serviceName,
        serviceId: action.serviceId,
        configSchema: action.configSchema,
        actionConfig: initialConfig,
        executionOrder: 0,
        // Metadata from service definition
        channelType: action.channelType || null,
      },
    });
  },

  clearAction: () => set({ action: null }),

  updateActionConfig: (config) =>
    set((s) => ({
      action: s.action
        ? { ...s.action, actionConfig: { ...s.action.actionConfig, ...config } }
        : null,
    })),

  getPayload: () => {
    const s = get();

    const mergeAuto = (config, schema) => {
      const merged = { ...config };
      if (schema?.properties) {
        for (const key of Object.keys(AUTO_CONFIG)) {
          if (key in schema.properties) {
            merged[key] = AUTO_CONFIG[key];
          }
        }
      }
      return merged;
    };

    const triggerPayload = s.trigger
      ? {
          triggerId: s.trigger.triggerId,
          logicalOperator: s.trigger.logicalOperator,
          triggerOrder: 0,
          triggerConfig: {
            ...mergeAuto(s.trigger.triggerConfig, s.trigger.configSchema),
            ...(s.trigger.enrichment ? { enrichment: s.trigger.enrichment } : {}),
          },
        }
      : null;

    return {
      ruleName: s.ruleName,
      description: s.description || null,
      isActive: s.isActive,
      priority: s.priority,
      triggers: triggerPayload ? [triggerPayload] : [],
      actions: s.action
        ? [
            {
              actionId: s.action.actionId,
              executionOrder: 0,
              actionConfig: mergeAuto(s.action.actionConfig, s.action.configSchema),
            },
          ]
        : [],
    };
  },

  reset: () => set(INITIAL_STATE),
}));
