import { useState } from 'react';
import { formatIngredientName, INGREDIENT_UNITS } from '../utils/ingredientUnits';

/**
 * CSV Column Selector
 * Allows users to select and order ingredients as CSV columns
 */
export default function CSVColumnSelector({ ingredients = [], value = [], onChange, error }) {
  const [showAvailable, setShowAvailable] = useState(false);

  const selectedColumns = value || [];
  const availableIngredients = ingredients.filter((ing) => !selectedColumns.includes(ing));

  const addColumn = (ingredient) => {
    onChange([...selectedColumns, ingredient]);
  };

  const removeColumn = (index) => {
    const updated = [...selectedColumns];
    updated.splice(index, 1);
    onChange(updated);
  };

  const moveUp = (index) => {
    if (index === 0) return;
    const updated = [...selectedColumns];
    [updated[index - 1], updated[index]] = [updated[index], updated[index - 1]];
    onChange(updated);
  };

  const moveDown = (index) => {
    if (index === selectedColumns.length - 1) return;
    const updated = [...selectedColumns];
    [updated[index], updated[index + 1]] = [updated[index + 1], updated[index]];
    onChange(updated);
  };

  const getColumnLabel = (ingredient) => {
    const unit = INGREDIENT_UNITS[ingredient];
    const name = formatIngredientName(ingredient);
    return unit ? `${name} (${unit.trim()})` : name;
  };

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-1.5">
          CSV Columns <span className="text-red-500">*</span>
        </label>
        <p className="text-xs text-slate-500 mb-3">
          Select which data to include in the CSV and arrange the column order
        </p>
      </div>

      {selectedColumns.length > 0 && (
        <div className="space-y-2">
          {selectedColumns.map((column, index) => (
            <div
              key={column}
              className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2.5"
            >
              <div className="flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => moveUp(index)}
                  disabled={index === 0}
                  className="text-slate-500 hover:text-emerald-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="Move up"
                >
                  <svg
                    className="h-3 w-3"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.5}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M4.5 15.75l7.5-7.5 7.5 7.5"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => moveDown(index)}
                  disabled={index === selectedColumns.length - 1}
                  className="text-slate-500 hover:text-emerald-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="Move down"
                >
                  <svg
                    className="h-3 w-3"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.5}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M19.5 8.25l-7.5 7.5-7.5-7.5"
                    />
                  </svg>
                </button>
              </div>

              <span className="flex-1 text-sm text-slate-300 font-mono">
                {getColumnLabel(column)}
              </span>

              <button
                type="button"
                onClick={() => removeColumn(index)}
                className="text-slate-500 hover:text-red-400 transition-colors"
                title="Remove column"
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
          ))}
        </div>
      )}

      {availableIngredients.length > 0 && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowAvailable((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-sm font-medium text-emerald-400 transition-colors hover:bg-emerald-500/20"
          >
            <svg
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            Add Column
          </button>

          {showAvailable && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowAvailable(false)} />

              <div className="absolute left-0 top-full z-20 mt-2 w-72 rounded-lg border border-white/[0.08] bg-slate-900 shadow-xl">
                <div className="border-b border-white/[0.06] px-3 py-2">
                  <p className="text-xs font-medium text-slate-400">Available Columns</p>
                </div>

                <div className="max-h-64 overflow-y-auto p-2">
                  {availableIngredients.map((ingredient) => (
                    <button
                      key={ingredient}
                      type="button"
                      onClick={() => {
                        addColumn(ingredient);
                        setShowAvailable(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white group"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-emerald-400">+</span>
                        <span className="font-mono text-xs">
                          {formatIngredientName(ingredient)}
                        </span>
                      </div>
                      {INGREDIENT_UNITS[ingredient] && (
                        <span className="text-xs text-slate-500 group-hover:text-slate-400">
                          {INGREDIENT_UNITS[ingredient].trim()}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {selectedColumns.length === 0 && (
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/[0.04] px-3 py-2">
          <p className="text-xs text-amber-400">
            No columns selected. Click "Add Column" to choose data fields.
          </p>
        </div>
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
