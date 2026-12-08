import React, { useMemo, useState } from 'react';
import { Check, MapPin, Plus, Radar, X } from 'lucide-react';
import { interpolateCopy, uiText } from '../../i18n/uiCopy.ts';
import type { LanguageCode, MoroccanCity } from '../../utils/marketplace.ts';
import {
  MAX_SERVICE_NEIGHBORHOODS,
  MIN_RECOMMENDED_SERVICE_ZONES,
  SERVICE_RADIUS_OPTIONS_KM,
  getLocalizedNeighborhoodName,
  getNeighborhoodsForCity,
  normalizeZoneText,
  sanitizeServiceNeighborhoods,
} from '../../utils/serviceZones.ts';

interface ProviderServiceZonesPickerProps {
  lang: LanguageCode;
  city: MoroccanCity;
  selectedZones: string[];
  onChangeZones: (zones: string[]) => void;
  radiusKm: number;
  onChangeRadiusKm: (radiusKm: number) => void;
}

export const ProviderServiceZonesPicker: React.FC<ProviderServiceZonesPickerProps> = ({
  lang,
  city,
  selectedZones,
  onChangeZones,
  radiusKm,
  onChangeRadiusKm,
}) => {
  const isAr = lang === 'ar';
  const ux = uiText(isAr).ux;
  const [customInput, setCustomInput] = useState('');

  const cityNeighborhoods = useMemo(() => getNeighborhoodsForCity(city), [city]);

  const selectedKeys = useMemo(
    () => new Set(selectedZones.map((z) => normalizeZoneText(z))),
    [selectedZones]
  );

  const presetKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const opt of cityNeighborhoods) {
      keys.add(normalizeZoneText(opt.nameFr));
      keys.add(normalizeZoneText(opt.nameAr));
      for (const alias of opt.aliases ?? []) {
        keys.add(normalizeZoneText(alias));
      }
    }
    return keys;
  }, [cityNeighborhoods]);

  const customZones = useMemo(
    () => selectedZones.filter((z) => !presetKeys.has(normalizeZoneText(z))),
    [selectedZones, presetKeys]
  );

  const isAtMax = selectedZones.length >= MAX_SERVICE_NEIGHBORHOODS;
  const isOptimalCount =
    selectedZones.length >= MIN_RECOMMENDED_SERVICE_ZONES &&
    selectedZones.length <= MAX_SERVICE_NEIGHBORHOODS;

  const togglePresetZone = (nameFr: string) => {
    const key = normalizeZoneText(nameFr);
    if (selectedKeys.has(key)) {
      onChangeZones(selectedZones.filter((z) => normalizeZoneText(z) !== key));
      return;
    }
    if (isAtMax) return;
    onChangeZones(sanitizeServiceNeighborhoods([...selectedZones, nameFr]));
  };

  const handleAddCustomZone = () => {
    const cleaned = customInput.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (cleaned.length < 2 || isAtMax) return;
    const key = normalizeZoneText(cleaned);
    if (!key || selectedKeys.has(key)) {
      setCustomInput('');
      return;
    }
    onChangeZones(sanitizeServiceNeighborhoods([...selectedZones, cleaned]));
    setCustomInput('');
  };

  const removeCustomZone = (zoneName: string) => {
    const key = normalizeZoneText(zoneName);
    onChangeZones(selectedZones.filter((z) => normalizeZoneText(z) !== key));
  };

  return (
    <div
      data-testid="provider-service-zones-picker"
      className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>{ux.serviceZonesSectionTitle}</span>
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            {ux.serviceZonesSectionHint}
          </p>
        </div>
        <span
          data-testid="service-zones-counter"
          className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold tabular-nums border ${
            isOptimalCount
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          {interpolateCopy(ux.serviceZonesCounter, {
            v0: selectedZones.length,
            v1: MAX_SERVICE_NEIGHBORHOODS,
          })}
        </span>
      </div>

      {/* Curated City Neighborhood Chips */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={ux.serviceZonesSectionTitle}>
          {cityNeighborhoods.map((opt) => {
            const optKey = normalizeZoneText(opt.nameFr);
            const isSelected = selectedKeys.has(optKey);
            const disabled = !isSelected && isAtMax;
            return (
              <button
                key={opt.nameFr}
                type="button"
                data-testid={`zone-chip-${opt.nameFr}`}
                aria-pressed={isSelected}
                disabled={disabled}
                onClick={() => togglePresetZone(opt.nameFr)}
                className={`inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                  isSelected
                    ? 'bg-emerald-700 text-white border-emerald-700 cursor-pointer'
                    : disabled
                    ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-800 cursor-pointer'
                }`}
              >
                {isSelected && <Check className="w-3 h-3 shrink-0" />}
                <span>{isAr ? opt.nameAr : opt.nameFr}</span>
              </button>
            );
          })}
        </div>

        {/* Custom added neighborhoods */}
        {customZones.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {customZones.map((zone) => (
              <span
                key={zone}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-700 text-white"
              >
                <span>{getLocalizedNeighborhoodName(city, zone, lang)}</span>
                <button
                  type="button"
                  aria-label={`${zone}`}
                  onClick={() => removeCustomZone(zone)}
                  className="p-0.5 rounded hover:bg-emerald-800 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Custom quartier entry */}
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            data-testid="service-zones-custom-input"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCustomZone();
              }
            }}
            disabled={isAtMax}
            maxLength={80}
            placeholder={ux.serviceZonesCustomPlaceholder}
            className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100 disabled:text-slate-400"
          />
          <button
            type="button"
            data-testid="service-zones-add-btn"
            disabled={isAtMax || customInput.trim().length < 2}
            onClick={handleAddCustomZone}
            className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{ux.serviceZonesAddCustomBtn}</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-500">
          {isAtMax ? ux.serviceZonesMaxReached : ux.serviceZonesRecommendedHint}
        </p>
      </div>

      {/* Service Radius Selector (km) */}
      <div className="pt-3 border-t border-slate-200/80 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Radar className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>{ux.serviceZonesRadiusLabel}</span>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={ux.serviceZonesRadiusLabel}>
          {SERVICE_RADIUS_OPTIONS_KM.map((km) => {
            const active = radiusKm === km;
            return (
              <button
                key={km}
                type="button"
                data-testid={`radius-option-${km}`}
                aria-pressed={active}
                onClick={() => onChangeRadiusKm(km)}
                className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg border tabular-nums transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {interpolateCopy(ux.serviceZonesKmOption, { v0: km })}
              </button>
            );
          })}
        </div>
        <p data-testid="service-zones-summary" className="text-[11px] text-emerald-800 font-medium">
          {selectedZones.length > 0
            ? interpolateCopy(ux.serviceZonesRadiusSummary, {
                v0: selectedZones.length,
                v1: radiusKm,
              })
            : interpolateCopy(ux.serviceZonesRadiusOnlySummary, {
                v0: radiusKm,
              })}
        </p>
      </div>
    </div>
  );
};
