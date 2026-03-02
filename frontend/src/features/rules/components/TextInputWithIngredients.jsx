import { useState, useRef, useCallback } from 'react';
import { Input } from '@/shared/components/ui/Input';
import { getIngredientTemplate, formatIngredientName } from '../utils/ingredientUnits';

/**
 * Text Input with Ingredient Insertion (IFTTT-style)
 * Allows users to insert template variables at cursor position with units
 */
export default function TextInputWithIngredients({
  label,
  value,
  onChange,
  placeholder,
  required,
  error,
  hint,
  maxLength,
  ingredients = [],
  multiline = false,
}) {
  const [showIngredients, setShowIngredients] = useState(false);
  const inputRef = useRef(null);

  const insertIngredient = useCallback(
    (ingredient) => {
      const input = inputRef.current;
      if (!input) return;

      const start = input.selectionStart || 0;
      const end = input.selectionEnd || 0;
      const currentValue = value || '';

      // Get ingredient template with units (e.g., "{{temperature}}°C")
      const ingredientText = getIngredientTemplate(ingredient);
      const before = currentValue.substring(0, start);
      const after = currentValue.substring(end);
      const newValue = before + ingredientText + after;

      onChange(newValue);

      setShowIngredients(false);

      setTimeout(() => {
        input.focus();
        const newCursorPos = start + ingredientText.length;
        input.setSelectionRange(newCursorPos, newCursorPos);
      }, 0);
    },
    [value, onChange]
  );

  const handleAddIngredientClick = useCallback(() => {
    setShowIngredients((prev) => !prev);
  }, []);

  if (!ingredients || ingredients.length === 0) {
    return multiline ? (
      <Textarea
        label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        error={error}
        hint={hint}
        maxLength={maxLength}
      />
    ) : (
      <Input
        label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        error={error}
        hint={hint}
        maxLength={maxLength}
      />
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        {label && <label className="block text-sm font-medium text-slate-300">{label}</label>}
      </div>

      {multiline ? (
        <textarea
          ref={inputRef}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          required={required}
          maxLength={maxLength}
          rows={4}
          className={`
            w-full rounded-lg border bg-white/[0.03] px-3 py-2 text-sm text-white 
            placeholder:text-slate-600 
            focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500
            ${error ? 'border-red-500' : 'border-white/[0.08]'}
          `}
        />
      ) : (
        <input
          ref={inputRef}
          type="text"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          required={required}
          maxLength={maxLength}
          className={`
            w-full rounded-lg border bg-white/[0.03] px-3 py-2 text-sm text-white 
            placeholder:text-slate-600 
            focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500
            ${error ? 'border-red-500' : 'border-white/[0.08]'}
          `}
        />
      )}

      <div className="flex items-center justify-between">
        <div className="relative">
          <button
            type="button"
            onClick={handleAddIngredientClick}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <svg
              className="h-3.5 w-3.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            Add ingredient
          </button>

          {showIngredients && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowIngredients(false)} />

              <div className="absolute left-0 top-full z-20 mt-2 w-64 rounded-lg border border-white/[0.08] bg-slate-900 shadow-xl">
                <div className="border-b border-white/[0.06] px-3 py-2">
                  <p className="text-xs font-medium text-slate-400">Available Ingredients</p>
                </div>

                <div className="max-h-64 overflow-y-auto p-2">
                  {ingredients.map((ingredient) => (
                    <button
                      key={ingredient}
                      type="button"
                      onClick={() => insertIngredient(ingredient)}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white group"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sky-400">+</span>
                        <code className="font-mono text-xs">
                          {formatIngredientName(ingredient)}
                        </code>
                      </div>
                      <span className="text-xs text-slate-500 group-hover:text-slate-400 font-mono">
                        {getIngredientTemplate(ingredient)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {hint && <span className="text-xs text-slate-500">{hint}</span>}
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

function Textarea({ label, value, onChange, placeholder, required, error, hint, maxLength }) {
  return (
    <div className="space-y-2">
      {label && <label className="block text-sm font-medium text-slate-300">{label}</label>}

      <textarea
        value={value || ''}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        maxLength={maxLength}
        rows={4}
        className={`
          w-full rounded-lg border bg-white/[0.03] px-3 py-2 text-sm text-white 
          placeholder:text-slate-600 
          focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500
          ${error ? 'border-red-500' : 'border-white/[0.08]'}
        `}
      />

      {hint && <span className="text-xs text-slate-500">{hint}</span>}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
