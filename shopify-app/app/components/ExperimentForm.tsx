import { useMemo, useState } from "react";
import { formatNumber, formatPercent, useLocale, useT, type MessageKey } from "../i18n";
import { emptyOp, opToDraft, type ExperimentDraft, type OpDraft, type VariantDraft } from "../lib/experiment-draft";
import { METRICS } from "../lib/experiment-input";
import { estimateTest, type FunnelRow } from "../lib/insights";
import { RECIPES, recipe } from "../lib/recipes";
import { DEVICES, PAGE_TYPES, SOURCES, VISITOR_TYPES } from "../shared/segments";
import { OP_TYPES } from "../shared/ops";
import { flag, MultiChoice, NumberField, Select, TextField } from "./ui";

type Errors = Record<string, string> | null | undefined;

export interface TrafficInputs {
  rows: FunnelRow[];
  days: number;
  minDays: number;
  maxDays: number;
}

/** How long this test would take at the store's recent pace, updated as the merchant edits it. */
function DurationEstimate({ draft, traffic }: { draft: ExperimentDraft; traffic: TrafficInputs }) {
  const t = useT();
  const locale = useLocale();
  const { pageType, pathFilter, device, visitor, source, country, metric, variants } = draft;
  const share = draft.traffic;
  const estimate = useMemo(
    () => estimateTest(traffic.rows, traffic.days, { pageType, pathFilter, device, visitor, source, country, traffic: share, metric, versions: variants.length }, traffic),
    [traffic, pageType, pathFilter, device, visitor, source, country, share, metric, variants.length],
  );
  if (estimate.kind !== "estimate") {
    return <s-banner heading={t("form.estimate")} tone="info">{t(`form.estimate.${estimate.kind}`)}</s-banner>;
  }
  return (
    <s-banner heading={t("form.estimate")} tone={estimate.verdict === "too_low" ? "warning" : "info"}>
      <s-stack direction="block" gap="small-200">
        <s-text>
          {t("form.estimate.pace", {
            perDay: formatNumber(locale, Math.round(estimate.perDay)),
            rate: formatPercent(locale, estimate.rate, 2),
            metric: t(`metric.${metric}` as MessageKey),
            d10: formatNumber(locale, estimate.d10 ?? 0),
            d20: formatNumber(locale, estimate.d20 ?? 0),
          })}
        </s-text>
        <s-text>{t(estimate.verdict === "too_low" && metric === "add_to_cart" ? "form.estimate.too_low_cart" : `form.estimate.${estimate.verdict}`, { n: estimate.maxDays })}</s-text>
        {estimate.narrowed ? <s-text color="subdued">{t("form.estimate.narrowed")}</s-text> : null}
      </s-stack>
    </s-banner>
  );
}

function OpEditor({ op, index, error, onChange, onRemove }: { op: OpDraft; index: number; error?: string; onChange: (patch: Partial<OpDraft>) => void; onRemove: () => void }) {
  const t = useT();
  const err = (code?: string) => (code ? t(`form.error.${code}` as MessageKey) : undefined);
  return (
    <s-box padding="base" borderWidth="base" borderRadius="base">
      <s-stack direction="block" gap="base">
        <s-stack direction="inline" gap="base" justifyContent="space-between" alignItems="center">
          <s-text type="strong">#{index + 1}</s-text>
          <s-button variant="tertiary" tone="critical" onClick={onRemove}>
            {t("form.removeOp")}
          </s-button>
        </s-stack>
        {error ? <s-banner tone="critical">{err(error)}</s-banner> : null}
        <Select
          label={t("form.op.type")}
          value={op.t}
          onValue={(v) => onChange({ t: v as OpDraft["t"] })}
          options={OP_TYPES.map((type) => ({ value: type, label: t(`form.op.type.${type}` as MessageKey) }))}
        />
        <TextField label={t("form.op.selector")} details={t("form.op.selector.help")} value={op.s} onValue={(s) => onChange({ s })} />
        {op.t === "text" || op.t === "insert" ? (
          <TextField label={t("form.op.value")} details={t("form.op.value.help")} value={op.v} onValue={(v) => onChange({ v })} />
        ) : null}
        {op.t === "insert" ? (
          <s-grid gridTemplateColumns="1fr 1fr" gap="base">
            <Select
              label={t("form.op.position")}
              value={op.p}
              onValue={(p) => onChange({ p: p as OpDraft["p"] })}
              options={(["before", "after", "prepend", "append"] as const).map((p) => ({ value: p, label: t(`form.op.position.${p}` as MessageKey) }))}
            />
            <Select
              label={t("form.op.kind")}
              value={op.k}
              onValue={(k) => onChange({ k: k as OpDraft["k"] })}
              options={(["note", "badge"] as const).map((k) => ({ value: k, label: t(`form.op.kind.${k}` as MessageKey) }))}
            />
          </s-grid>
        ) : null}
        {op.t === "style" ? <TextField multiline rows={3} label={t("form.op.css")} details={t("form.op.css.help")} value={op.css} onValue={(css) => onChange({ css })} /> : null}
        {op.t === "move" ? (
          <s-grid gridTemplateColumns="1fr 2fr" gap="base">
            <Select
              label={t("form.op.position")}
              value={op.p === "before" ? "before" : "after"}
              onValue={(p) => onChange({ p: p as OpDraft["p"] })}
              options={(["before", "after"] as const).map((p) => ({ value: p, label: t(`form.op.position.${p}` as MessageKey) }))}
            />
            <TextField label={t("form.op.to")} value={op.to} onValue={(to) => onChange({ to })} />
          </s-grid>
        ) : null}
      </s-stack>
    </s-box>
  );
}

const KEYS = ["control", "b", "c"];

function VariantEditor({ variant, index, errors, onChange }: { variant: VariantDraft; index: number; errors: Errors; onChange: (v: VariantDraft) => void }) {
  const t = useT();
  const key = KEYS[index];
  const opError = (oi: number) => errors?.[`variants.${index}.ops.${oi}`];
  const listError = errors?.[`variants.${index}.ops`];
  return (
    <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
      <s-stack direction="block" gap="base">
        <s-heading>{t("form.variant", { key: key.toUpperCase() })}</s-heading>
        <s-grid gridTemplateColumns="2fr 1fr" gap="base">
          <TextField label={t("form.variant.name")} value={variant.name} onValue={(name) => onChange({ ...variant, name })} />
          <NumberField
            label={t("form.variant.weight")}
            min={1}
            max={100}
            value={variant.weight}
            error={errors?.[`variants.${index}.weight`] ? t("form.error.between_1_100") : undefined}
            onValue={(weight) => onChange({ ...variant, weight })}
          />
        </s-grid>
        {listError ? <s-banner tone="critical">{t(`form.error.${listError}` as MessageKey)}</s-banner> : null}
        {variant.ops.map((op, oi) => (
          <OpEditor
            key={op.key}
            op={op}
            index={oi}
            error={opError(oi)}
            onChange={(patch) => onChange({ ...variant, ops: variant.ops.map((o, j) => (j === oi ? { ...o, ...patch } : o)) })}
            onRemove={() => onChange({ ...variant, ops: variant.ops.filter((_, j) => j !== oi) })}
          />
        ))}
        <s-button onClick={() => onChange({ ...variant, ops: [...variant.ops, emptyOp()] })}>{t("form.addOp")}</s-button>
      </s-stack>
    </s-box>
  );
}

export function ExperimentForm({ initial, traffic, errors, busy, onSubmit }: { initial: ExperimentDraft; traffic: TrafficInputs; errors: Errors; busy: boolean; onSubmit: (draft: ExperimentDraft) => void }) {
  const t = useT();
  const [d, setD] = useState<ExperimentDraft>(initial);
  // Bumped when a recipe rewrites the changes, so the fields remount with the new values.
  const [revision, setRevision] = useState(0);
  const set = (patch: Partial<ExperimentDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const err = (field: string) => (errors?.[field] ? t(`form.error.${errors[field]}` as MessageKey) : undefined);

  const applyRecipe = (key: string) => {
    const r = recipe(key);
    if (!r) return;
    setD((prev) => ({
      ...prev,
      pageType: r.pageType,
      device: prev.device.length ? prev.device : (r.defaultSegment?.device ?? []),
      variants: prev.variants.map((v, i) => (i === 1 ? { ...v, ops: r.ops("").map(opToDraft) } : v)),
    }));
    setRevision((n) => n + 1);
  };

  return (
    <s-stack direction="block" gap="base">
      {errors && Object.keys(errors).length ? <s-banner tone="critical">{t("form.errors")}</s-banner> : null}
      <s-section heading={t("form.section.why")}>
        <s-stack direction="block" gap="base">
          <TextField label={t("form.name")} value={d.name} error={err("name")} onValue={(name) => set({ name })} />
          <TextField multiline rows={3} label={t("form.hypothesis")} details={t("form.hypothesis.help")} value={d.hypothesis} error={err("hypothesis")} onValue={(hypothesis) => set({ hypothesis })} />
          <TextField multiline rows={2} label={`${t("form.observation")} (${t("common.optional")})`} details={t("form.observation.help")} value={d.observation} error={err("observation")} onValue={(observation) => set({ observation })} />
        </s-stack>
      </s-section>

      <s-section heading={t("form.section.where")}>
        <s-stack direction="block" gap="base">
          <s-grid gridTemplateColumns="1fr 1fr" gap="base">
            <Select
              label={t("form.pageType")}
              value={d.pageType}
              error={err("pageType")}
              onValue={(pageType) => set({ pageType })}
              options={PAGE_TYPES.map((p) => ({ value: p, label: t(`page.${p}` as MessageKey) }))}
            />
            <TextField label={t("form.pathFilter")} details={t("form.pathFilter.help")} value={d.pathFilter} error={err("pathFilter")} onValue={(pathFilter) => set({ pathFilter })} />
          </s-grid>
          <s-grid gridTemplateColumns="1fr 1fr 1fr" gap="base">
            <MultiChoice label={t("form.device")} values={d.device} onValues={(device) => set({ device })} options={DEVICES.map((v) => ({ value: v, label: t(`device.${v}` as MessageKey) }))} />
            <MultiChoice label={t("form.visitor")} values={d.visitor} onValues={(visitor) => set({ visitor })} options={VISITOR_TYPES.map((v) => ({ value: v, label: t(`visitor.${v}` as MessageKey) }))} />
            <MultiChoice label={t("form.source")} values={d.source} onValues={(source) => set({ source })} options={SOURCES.map((v) => ({ value: v, label: t(`source.${v}` as MessageKey) }))} />
          </s-grid>
          <s-grid gridTemplateColumns="1fr 1fr 1fr" gap="base">
            <TextField label={t("form.country")} details={t("form.country.help")} value={d.country} error={err("country")} onValue={(country) => set({ country })} />
            <NumberField label={t("form.traffic")} min={1} max={100} value={d.traffic} error={err("traffic")} onValue={(traffic) => set({ traffic })} />
            <Select label={t("form.metric")} value={d.metric} error={err("metric")} onValue={(metric) => set({ metric })} options={METRICS.map((m) => ({ value: m, label: t(`metric.${m}` as MessageKey) }))} />
          </s-grid>
          <DurationEstimate draft={d} traffic={traffic} />
        </s-stack>
      </s-section>

      <s-section heading={t("form.section.changes")}>
        <s-stack direction="block" gap="base" key={revision}>
          <Select
            label={t("form.recipe")}
            value=""
            onValue={(v) => v && applyRecipe(v)}
            options={[{ value: "", label: t("form.recipe.none") }, ...RECIPES.map((r) => ({ value: r.key, label: t(`form.recipe.${r.key}` as MessageKey) }))]}
          />
          {err("variants") ? <s-banner tone="critical">{err("variants")}</s-banner> : null}
          <s-paragraph>
            <s-text color="subdued">{t("form.control")}</s-text>
          </s-paragraph>
          {d.variants.slice(1).map((v, i) => (
            <VariantEditor key={i + 1} index={i + 1} variant={v} errors={errors} onChange={(nv) => set({ variants: d.variants.map((x, j) => (j === i + 1 ? nv : x)) })} />
          ))}
          {d.variants.length < 3 ? (
            <s-button onClick={() => set({ variants: [...d.variants, { name: "C", weight: 50, ops: [emptyOp()] }] })}>{t("form.addVariant")}</s-button>
          ) : (
            <s-button variant="tertiary" tone="critical" onClick={() => set({ variants: d.variants.slice(0, 2) })}>
              {t("form.removeVariant")}
            </s-button>
          )}
        </s-stack>
      </s-section>

      <s-stack direction="inline" gap="base" justifyContent="end">
        <s-button variant="primary" onClick={() => onSubmit(d)} {...flag("loading", busy)}>
          {t("form.save")}
        </s-button>
      </s-stack>
    </s-stack>
  );
}
