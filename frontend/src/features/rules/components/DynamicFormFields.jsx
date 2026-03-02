/* eslint-disable react-refresh/only-export-components */
import { Input } from '@/shared/components/ui/Input';
import { Select } from '@/shared/components/ui/Input';
import TextInputWithIngredients from './TextInputWithIngredients';
import CSVColumnSelector from './CSVColumnSelector';

export default function DynamicFormFields({
  schema,
  values = {},
  onChange,
  hideFields = [],
  errors = {},
  triggerIngredients = [],
}) {
  if (!schema?.properties) {
    return <p className="py-4 text-center text-sm text-slate-600">No configuration needed.</p>;
  }

  const UNSUPPORTED_TYPES = ['object'];
  const visibleEntries = Object.entries(schema.properties).filter(([key, prop]) => {
    if (hideFields.includes(key)) return false;
    if (prop.hidden) return false;
    if (UNSUPPORTED_TYPES.includes(prop.type)) return false;
    if (prop.format === 'column-select') return true;
    if (prop.type === 'array') return false;
    return true;
  });

  if (visibleEntries.length === 0) {
    return <p className="py-4 text-center text-sm text-slate-600">No configuration needed.</p>;
  }

  const requiredFields = schema.required || [];

  const handleFieldChange = (key, value) => {
    onChange({ ...values, [key]: value });
  };

  return (
    <div className="space-y-3">
      {visibleEntries.map(([key, prop]) => {
        const isRequired = requiredFields.includes(key);
        const label = prop.description || key;
        const currentValue = values[key] ?? prop.default ?? '';
        const fieldError = errors[key];

        if (prop.format === 'column-select') {
          return (
            <CSVColumnSelector
              key={key}
              ingredients={triggerIngredients}
              value={currentValue}
              onChange={(value) => handleFieldChange(key, value)}
              error={fieldError}
            />
          );
        }

        if (prop.enum) {
          const isNumericEnum = prop.type === 'number' || prop.type === 'integer';
          return (
            <Select
              key={key}
              label={
                <>
                  {label}
                  {isRequired && <span className="text-red-500 ml-1">*</span>}
                </>
              }
              value={currentValue}
              onChange={(e) => {
                const raw = e.target.value;
                handleFieldChange(key, isNumericEnum && raw !== '' ? Number(raw) : raw);
              }}
              error={fieldError}
              hint={isRequired ? 'Required' : 'Optional'}
              required={isRequired}
            >
              <option value="">-- Select an option --</option>
              {prop.enum.map((opt, i) => (
                <option key={opt} value={opt}>
                  {prop.enumLabels?.[i] || formatEnumLabel(opt)}
                </option>
              ))}
            </Select>
          );
        }

        if (prop.type === 'boolean') {
          return (
            <Select
              key={key}
              label={
                <>
                  {label}
                  {isRequired && <span className="text-red-500 ml-1">*</span>}
                </>
              }
              value={currentValue === '' ? '' : String(currentValue)}
              onChange={(e) =>
                handleFieldChange(key, e.target.value === '' ? '' : e.target.value === 'true')
              }
              error={fieldError}
              hint={isRequired ? 'Required' : 'Optional'}
              required={isRequired}
            >
              <option value="">-- Select --</option>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </Select>
          );
        }

        if (prop.type === 'number' || prop.type === 'integer') {
          return (
            <Input
              key={key}
              type="number"
              label={
                <>
                  {label}
                  {isRequired && <span className="text-red-500 ml-1">*</span>}
                </>
              }
              value={currentValue}
              min={prop.minimum}
              max={prop.maximum}
              step={prop.type === 'integer' ? 1 : 'any'}
              placeholder={
                prop.default !== undefined ? `Default: ${prop.default}` : 'Enter a value'
              }
              error={fieldError}
              hint={isRequired ? 'Required' : 'Optional'}
              required={isRequired}
              onChange={(e) => {
                const val = e.target.value;
                handleFieldChange(key, val === '' ? '' : Number(val));
              }}
            />
          );
        }

        const isTemplate =
          prop.format === 'template' || prop.format === 'template-multiline';
        const isMultiline = prop.format === 'template-multiline';

        const inputType =
          prop.format === 'email'
            ? 'email'
            : prop.format === 'uri'
              ? 'url'
              : prop.pattern?.includes('[0-9]') && prop.pattern?.includes(':')
                ? 'time'
                : 'text';

        const maxLen = prop.maxLength || (prop.type === 'string' ? 1000 : undefined);

        if (isTemplate) {
          return (
            <TextInputWithIngredients
              key={key}
              label={
                <>
                  {label}
                  {isRequired && <span className="text-red-500 ml-1">*</span>}
                </>
              }
              value={currentValue}
              placeholder={prop.placeholder || 'Enter a value'}
              maxLength={maxLen}
              error={fieldError}
              hint={isRequired ? 'Required' : 'Optional'}
              required={isRequired}
              onChange={(value) => handleFieldChange(key, value)}
              ingredients={triggerIngredients}
              multiline={isMultiline}
            />
          );
        }

        return (
          <Input
            key={key}
            type={inputType}
            label={
              <>
                {label}
                {isRequired && <span className="text-red-500 ml-1">*</span>}
              </>
            }
            value={currentValue}
            placeholder={prop.placeholder || 'Enter a value'}
            maxLength={maxLen}
            error={fieldError}
            hint={isRequired ? 'Required' : 'Optional'}
            required={isRequired}
            onChange={(e) => handleFieldChange(key, e.target.value)}
          />
        );
      })}
    </div>
  );
}

function formatEnumLabel(value) {
  const OPERATOR_LABELS = {
    gt: '> Greater than',
    lt: '< Less than',
    eq: '= Equal to',
    gte: '>= Greater than or equal',
    lte: '<= Less than or equal',
    ne: '!= Not equal',
  };

  return OPERATOR_LABELS[value] || value;
}

export function validateConfig(schema, values, hideFields = []) {
  if (!schema?.properties) return {};

  const errors = {};
  const required = schema.required || [];

  const UNSUPPORTED = ['object'];

  for (const [key, prop] of Object.entries(schema.properties)) {
    if (hideFields.includes(key)) continue;
    if (prop.hidden) continue;
    if (UNSUPPORTED.includes(prop.type)) continue;
    if (prop.type === 'array' && prop.format !== 'column-select') continue;

    const val = values[key];
    const isEmpty =
      val === '' || val === null || val === undefined || (Array.isArray(val) && val.length === 0);

    if (required.includes(key) && isEmpty) {
      errors[key] =
        prop.format === 'column-select'
          ? 'Please select at least one column'
          : `Please fill in this field`;
      continue;
    }

    if (isEmpty) continue;

    if (prop.type === 'number' || prop.type === 'integer') {
      const num = Number(val);
      if (Number.isNaN(num)) {
        errors[key] = 'Please enter a valid number';
      } else if (prop.minimum !== undefined && num < prop.minimum) {
        errors[key] = `Minimum value is ${prop.minimum}`;
      } else if (prop.maximum !== undefined && num > prop.maximum) {
        errors[key] = `Maximum value is ${prop.maximum}`;
      }
    }

    if (prop.enum && !prop.enum.includes(val)) {
      errors[key] = 'Please select a valid option';
    }
  }

  return errors;
}
