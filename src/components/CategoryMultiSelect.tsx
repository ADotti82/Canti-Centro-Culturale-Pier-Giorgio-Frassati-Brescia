import {Check, ChevronDown, Search, Tag, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {CATEGORY_GROUPS, MAX_CATEGORIES_PER_SONG} from '../lib/categories';

interface Props {
  selected: string[];
  onChange: (next: string[]) => void;
  label?: string;
}

export function CategoryMultiSelect({
  selected,
  onChange,
  label = 'Categorie del canto (fino a 10)',
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState('');

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filteredGroups = useMemo(() => {
    const q = filter
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    if (!q) return CATEGORY_GROUPS;
    return CATEGORY_GROUPS.map((g) => ({
      ...g,
      categories: g.categories.filter((cat) =>
        cat
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .includes(q),
      ),
    })).filter((g) => g.categories.length > 0);
  }, [filter]);

  const toggleCategory = (cat: string) => {
    if (selectedSet.has(cat)) {
      onChange(selected.filter((c) => c !== cat));
      return;
    }
    if (selected.length >= MAX_CATEGORIES_PER_SONG) return;
    onChange([...selected, cat]);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="block text-xs font-medium text-stone-600 dark:text-stone-400">
          {label}
        </span>
        <span className="text-[11px] text-stone-500 tabular-nums">
          {selected.length}/{MAX_CATEGORIES_PER_SONG}
        </span>
      </div>

      {/* Selected categories summary & toggle */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex-1 min-h-[34px] text-left text-xs font-medium text-stone-700 dark:text-stone-200 inline-flex items-center gap-2 cursor-pointer"
          >
            <Tag className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>
              {selected.length === 0
                ? 'Seleziona una o più categorie liturgiche…'
                : `${selected.length} ${selected.length === 1 ? 'categoria selezionata' : 'categorie selezionate'}`}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-stone-400 ml-auto transition-transform ${expanded ? 'rotate-180' : ''}`}
            />
          </button>
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-[11px] font-medium text-stone-500 hover:text-red-600 dark:hover:text-red-400 px-2 py-1 cursor-pointer"
            >
              Svuota
            </button>
          )}
        </div>

        {selected.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-stone-200/70 dark:border-stone-800">
            {selected.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCategory(cat)}
                aria-label={`Rimuovi categoria ${cat}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-800/10 dark:bg-teal-400/15 text-teal-900 dark:text-teal-200 text-[11px] font-medium hover:bg-red-100 dark:hover:bg-red-950/40 hover:text-red-800 dark:hover:text-red-300 transition-colors cursor-pointer"
              >
                <span>{cat}</span>
                <X className="w-3 h-3 shrink-0" />
              </button>
            ))}
          </div>
        )}

        {expanded && (
          <div className="pt-2 border-t border-stone-200/70 dark:border-stone-800 space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Cerca tra le 40 categorie (es. Avvento, Offertorio, Taizé)..."
                className="w-full min-h-[38px] pl-8 pr-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131e21] text-xs"
              />
            </div>

            <div className="max-h-64 overflow-y-auto pr-1 space-y-3">
              {filteredGroups.length === 0 ? (
                <p className="text-xs text-stone-500 text-center py-4">
                  Nessuna categoria trovata per “{filter}”.
                </p>
              ) : (
                filteredGroups.map((group) => (
                  <div key={group.id} className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 px-1">
                      {group.label}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                      {group.categories.map((cat) => {
                        const isSelected = selectedSet.has(cat);
                        const atLimit =
                          !isSelected && selected.length >= MAX_CATEGORIES_PER_SONG;
                        return (
                          <button
                            key={cat}
                            type="button"
                            disabled={atLimit}
                            onClick={() => toggleCategory(cat)}
                            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center gap-2 border transition-colors cursor-pointer disabled:opacity-45 ${
                              isSelected
                                ? 'border-teal-700/50 bg-teal-800/10 dark:bg-teal-400/15 text-teal-950 dark:text-teal-100 font-medium'
                                : 'border-transparent bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/70'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                                isSelected
                                  ? 'bg-teal-800 dark:bg-teal-500 border-teal-800 dark:border-teal-500 text-white'
                                  : 'border-stone-300 dark:border-stone-600'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                            </span>
                            <span className="leading-snug">{cat}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
