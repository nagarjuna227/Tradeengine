import React from 'react';
import { JsonSchemaProp, StrategyInfo } from '../../api/client';

// Renders a strategy's parameters from its pydantic JSON schema, so new backend
// parameters appear here without frontend changes.

const label = (key: string, p: JsonSchemaProp) => p.title || key.replace(/_/g, ' ');

export function schemaDefaults(s: StrategyInfo): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(s.params_schema.properties || {})) {
    if (p.type === 'array') continue;
    if (p.default !== undefined) out[k] = p.default;
  }
  return out;
}

export const inputCls =
  'w-full bg-[#1e222d] border border-[#2a2e39] rounded px-2 py-1 text-xs text-[#d1d4dc] focus:outline-none focus:border-[#2962ff]';

export const ParamForm: React.FC<{
  strategy: StrategyInfo;
  values: Record<string, unknown>;
  onChange: (v: Record<string, unknown>) => void;
}> = ({ strategy, values, onChange }) => {
  const props = strategy.params_schema.properties || {};
  const set = (k: string, v: unknown) => onChange({ ...values, [k]: v });
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-2">
      {Object.entries(props).map(([k, p]) => {
        if (p.type === 'array') return null; // e.g. custom-script signals: filled by the app
        const enumVals = p.enum || p.allOf?.[0]?.enum;
        const v = values[k] ?? p.default;
        return (
          <label key={k} className={`flex flex-col gap-1 ${p.type === 'boolean' ? 'justify-end' : ''}`} title={p.description}>
            {p.type === 'boolean' ? (
              <span className="flex items-center gap-2 text-xs text-[#d1d4dc] capitalize">
                <input type="checkbox" checked={Boolean(v)} onChange={e => set(k, e.target.checked)} />
                {label(k, p)}
              </span>
            ) : (
              <>
                <span className="text-[10px] uppercase tracking-wide text-[#787b86]">{label(k, p)}</span>
                {enumVals ? (
                  <select className={inputCls} value={String(v)} onChange={e => set(k, e.target.value)}>
                    {enumVals.map(x => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                ) : p.type === 'number' || p.type === 'integer' ? (
                  <input
                    type="number"
                    className={inputCls}
                    step={p.type === 'integer' ? 1 : 0.05}
                    min={p.minimum ?? p.exclusiveMinimum}
                    max={p.maximum}
                    value={v as number}
                    onChange={e => set(k, e.target.value === '' ? '' : Number(e.target.value))}
                  />
                ) : (
                  <input className={inputCls} value={String(v ?? '')} onChange={e => set(k, e.target.value)} />
                )}
              </>
            )}
          </label>
        );
      })}
    </div>
  );
};
