"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Save } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  maxCm,
  parseChart,
  geometryCapacityL,
  safeLitresFromCm,
  validateStrappingTable,
} from "@/lib/calc";
import { appendLedger } from "@/lib/ledger";
import { Alert, Card, DipstickField, NumberField, PageHeader, fmt, useT } from "@/components/ui";
import type { Calibration, DipstickType, Tank } from "@/lib/types";

export default function TanksPage() {
  const { state, mutate } = useStore();
  const { t } = useT();
  const { tanks, settings } = state;
  const [tankId, setTankId] = useState(tanks[0]?.id ?? "");
  const tank = tanks.find((x) => x.id === tankId) ?? tanks[0];

  const [cm, setCm] = useState<number>(0);
  const [waterMm, setWaterMm] = useState<string>("");
  const [dipstickType, setDipstickType] = useState<DipstickType>("wooden");
  const [saved, setSaved] = useState<string | null>(null);

  const waterThresholdMm = settings.waterThresholdMm ?? 15;
  const waterMmNum = waterMm === "" ? null : Number(waterMm);
  const waterCmNum = waterMmNum !== null && Number.isFinite(waterMmNum) ? waterMmNum / 10 : null;

  const dipResult = useMemo(() => (tank ? safeLitresFromCm(tank, cm) : null), [tank, cm]);
  const litres = dipResult && dipResult.ok ? dipResult.litres : 0;
  const waterResult = useMemo(
    () => (tank && waterCmNum !== null ? safeLitresFromCm(tank, waterCmNum) : null),
    [tank, waterCmNum]
  );
  const waterLitres = waterResult && waterResult.ok ? waterResult.litres : null;
  const waterNegative = waterMmNum !== null && (!Number.isFinite(waterMmNum) || waterMmNum < 0);
  const limit = tank ? maxCm(tank) : 0;
  const strapCheck =
    tank && tank.calibration.mode === "table" ? validateStrappingTable(tank.calibration.points) : null;
  const dipError = dipResult && !dipResult.ok ? dipResult.error : null;
  const outOfRange = !tank || Boolean(dipError) || waterNegative || (strapCheck !== null && !strapCheck.ok);

  const recordDip = () => {
    if (!tank || outOfRange) return;
    const reading = {
      id: `D-${Date.now()}`,
      ts: new Date().toISOString(),
      tankId: tank.id,
      cm,
      litres,
      waterCm: waterCmNum,
      waterLitres,
      kind: "DIP" as const,
      dipstickType,
      role: settings.role,
    };
    mutate((s) => ({
      ...s,
      dips: [...s.dips, reading],
      ledger: appendLedger(
        s.ledger,
        settings.role,
        "DIP_RECORDED",
        `${tank.name}: ${cm} cm = ${litres} L${waterMmNum ? ` | water ${waterMmNum} mm` : ""} [${dipstickType}]`,
        reading
      ),
    }));
    setSaved(`${tank.name}: ${fmt(litres)} L (${dipstickType})`);
  };

  const updateCalibration = (tankPatch: Partial<Tank>) => {
    if (!tank) return;
    mutate((s) => ({
      ...s,
      tanks: s.tanks.map((x) => (x.id === tank.id ? { ...x, ...tankPatch } : x)),
      ledger: appendLedger(
        s.ledger,
        settings.role,
        "TANK_CONFIG",
        `${tank.name} calibration updated`,
        tankPatch
      ),
    }));
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("tanksTitle")}
        sub={`${settings.siteCode} · ${settings.stationName} · ${settings.brandNetwork} · Mgr: ${settings.section162Manager} — ${t("tanksSub")}`}
      />

      <Alert tone="warn">
        <span className="flex items-start gap-2">
          <AlertTriangle size={24} aria-hidden="true" className="mt-0.5 shrink-0 text-amber-400" />
          <span>
            <strong>{t("safetyTitle")}</strong>
            <br />
            {t("safetyBody")}
          </span>
        </span>
      </Alert>

      <Card title={t("dipCm")}>
        <div className="space-y-3">
          <label className="block">
            <span className="label">{t("tanksTitle")}</span>
            <select className="field" value={tank?.id} onChange={(e) => setTankId(e.target.value)}>
              {tanks.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} — {x.product}
                </option>
              ))}
            </select>
          </label>

          <DipstickField value={dipstickType} onChange={setDipstickType} />

          <NumberField
            label={t("dipCm")}
            value={cm}
            onChange={setCm}
            step="0.1"
            hint={`0 – ${limit} cm`}
          />
          {dipError ? (
            <div data-testid="dip-bounds-error">
              <Alert tone="danger">{dipError}</Alert>
            </div>
          ) : null}
          {strapCheck && !strapCheck.ok ? (
            <Alert tone="danger">{strapCheck.errors.join(" · ")}</Alert>
          ) : null}

          <label className="block">
            <span className="label">{t("waterMm")} (optional)</span>
            <input
              className="field"
              type="number"
              inputMode="decimal"
              step="0.5"
              min={0}
              placeholder="e.g. 0"
              value={waterMm}
              onChange={(e) => setWaterMm(e.target.value)}
            />
          </label>

          {waterNegative ? (
            <Alert tone="danger">
              INVALID_TANK_BOUNDS: Water level cannot be negative ({waterMmNum} mm).
            </Alert>
          ) : null}
          {waterMmNum !== null && waterMmNum > waterThresholdMm ? (
            <Alert tone="danger">
              Trigger 3 Water Ingress Alert: {waterMmNum} mm exceeds {waterThresholdMm} mm safe threshold.
            </Alert>
          ) : null}

          <div className="rounded-xl border border-amber-500/50 bg-slate-950 p-4">
            <p className="text-base font-bold text-muted">{t("litres")}</p>
            <p className="break-words font-mono text-4xl font-extrabold text-emerald-300 sm:text-5xl" data-testid="litres">
              {fmt(litres)} L
            </p>
            {waterLitres !== null ? (
              <p className="mt-1 text-base font-bold text-muted">
                Water volume estimate: {fmt(waterLitres)} L ({waterMmNum} mm)
              </p>
            ) : null}
          </div>

          <button
            type="button"
            className="btn w-full"
            onClick={recordDip}
            disabled={outOfRange}
          >
            <Save size={20} aria-hidden="true" />
            {t("recordDip")}
          </button>
          {saved ? <Alert tone="ok">{t("dipLocked")}: {saved}</Alert> : null}
        </div>
      </Card>

      {tank ? (
        <Card title={`${tank.name} · ${t("capacity")}`}>
          <CalibrationEditor
            key={tank.id}
            tank={tank}
            onSave={updateCalibration}
            capacityText={t("capacityWarn")}
          />
        </Card>
      ) : null}
    </div>
  );
}

function CalibrationEditor({
  tank,
  onSave,
  capacityText,
}: {
  tank: Tank;
  onSave: (patch: Partial<Tank>) => void;
  capacityText: string;
}) {
  const { t } = useT();
  const [mode, setMode] = useState<Calibration["mode"]>(tank.calibration.mode);
  const [capacityL, setCapacityL] = useState<number>(tank.capacityL);
  const [diameterCm, setDiameterCm] = useState<number>(
    tank.calibration.mode === "geometry" ? tank.calibration.diameterCm : 200
  );
  const [lengthCm, setLengthCm] = useState<number>(
    tank.calibration.mode === "geometry" ? tank.calibration.lengthCm : 955
  );
  const [chartText, setChartText] = useState<string>(
    tank.calibration.mode === "table"
      ? tank.calibration.points.map((p) => `${p.cm},${p.litres}`).join("\n")
      : "0,0\n100,30000"
  );
  const [errors, setErrors] = useState<string[]>([]);
  const liveChart = mode === "table" ? parseChart(chartText) : null;
  const liveChartErrors = liveChart ? liveChart.errors : [];

  const draft: Tank = {
    ...tank,
    capacityL,
    calibration:
      mode === "geometry"
        ? { mode, diameterCm, lengthCm }
        : { mode, points: parseChart(chartText).points },
  };
  const geo = geometryCapacityL(draft);
  const capWarn =
    geo !== null && capacityL > 0 && Math.abs(geo - capacityL) / capacityL > 0.01;

  const save = () => {
    if (mode === "table") {
      const parsed = parseChart(chartText);
      if (parsed.errors.length) return setErrors(parsed.errors);
      setErrors([]);
      onSave({ capacityL, calibration: { mode, points: parsed.points } });
    } else {
      setErrors([]);
      onSave({ capacityL, calibration: { mode, diameterCm, lengthCm } });
    }
  };

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="label">Calibration</span>
        <select
          className="field"
          value={mode}
          onChange={(e) => setMode(e.target.value as Calibration["mode"])}
        >
          <option value="geometry">Horizontal cylinder (diameter &amp; length)</option>
          <option value="table">Custom strapping chart (cm,litres)</option>
        </select>
      </label>

      <NumberField label={`${t("capacity")} (L)`} value={capacityL} onChange={setCapacityL} step="1" />

      {mode === "geometry" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <NumberField label="Diameter (cm)" value={diameterCm} onChange={setDiameterCm} step="0.1" />
          <NumberField label="Length (cm)" value={lengthCm} onChange={setLengthCm} step="0.1" />
        </div>
      ) : (
        <label className="block">
          <span className="label">Chart (one &quot;cm,litres&quot; per line)</span>
          <textarea
            className="field min-h-[160px] font-mono text-base"
            data-testid="strapping-chart-textarea"
            value={chartText}
            onChange={(e) => setChartText(e.target.value)}
          />
        </label>
      )}

      {capWarn ? (
        <Alert tone="danger">
          {capacityText}: {fmt(geo, 0)} L
        </Alert>
      ) : null}
      {errors.length || liveChartErrors.length ? (
        <div data-testid="calibration-errors">
          <Alert tone="danger">
            {t("chartErrors")}: {Array.from(new Set([...errors, ...liveChartErrors])).join("; ")}
          </Alert>
        </div>
      ) : null}

      <button
        type="button"
        className="btn-ghost w-full"
        data-testid="save-calibration-btn"
        onClick={save}
        disabled={liveChartErrors.length > 0}
      >
        <Save size={20} aria-hidden="true" />
        {t("save")}
      </button>
    </div>
  );
}
