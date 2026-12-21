import React, { useEffect, useMemo, useState } from 'react';
import {
  CURRICULUM_SUBJECTS,
  CURRICULUM_SUBJECT_LABELS,
  type CatalogCourseTemplate,
  type ChildCourseEnrollment,
  type CurriculumDeliveryMode,
  type CurriculumSubject,
  type CurriculumWeekday,
} from '@xploreos/shared';
import { BookPlus, Coins, Minus, Plus, Trash2, X } from 'lucide-react';
import {
  deliveryBadge,
  formatUnits,
  formatWeeklyPace,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  type CurriculumCustomCourseInput,
} from '../utils/curriculum-api';

export type EnrollSheetMode = 'add' | 'edit' | 'custom';

export interface EnrollSheetValues {
  weeklyPace: number;
  weekdays: CurriculumWeekday[];
  rewardCoins: number;
  customCourse?: CurriculumCustomCourseInput;
}

interface CourseEnrollSheetProps {
  open: boolean;
  mode: EnrollSheetMode;
  course?: CatalogCourseTemplate | null;
  enrollment?: ChildCourseEnrollment | null;
  childName?: string;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (values: EnrollSheetValues) => void | Promise<void>;
  onUnenroll?: () => void | Promise<void>;
}

const MIN_PACE = 1;
const MAX_PACE = 14;
const MAX_COINS = 25;

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export const CourseEnrollSheet: React.FC<CourseEnrollSheetProps> = ({
  open,
  mode,
  course,
  enrollment,
  childName,
  busy = false,
  onClose,
  onSubmit,
  onUnenroll,
}) => {
  const initialPace = enrollment?.weeklyPace ?? course?.defaultWeeklyPace ?? 3;
  const minPace = initialPace > 0 && initialPace < MIN_PACE ? initialPace : MIN_PACE;

  const [pace, setPace] = useState(initialPace);
  const [weekdays, setWeekdays] = useState<CurriculumWeekday[]>([]);
  const [coins, setCoins] = useState(15);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<CurriculumSubject>('language_arts');
  const [units, setUnits] = useState('');
  const [unitLabel, setUnitLabel] = useState('pages');
  const [delivery, setDelivery] = useState<CurriculumDeliveryMode>('hybrid_companion');

  useEffect(() => {
    if (!open) return;
    const startPace = enrollment?.weeklyPace ?? course?.defaultWeeklyPace ?? 3;
    setPace(clamp(startPace, startPace > 0 && startPace < 1 ? startPace : MIN_PACE, MAX_PACE));
    setWeekdays([...(enrollment?.weekdays ?? course?.defaultWeekdays ?? [])]);
    setCoins(clamp(enrollment?.rewardCoins ?? course?.rewardCoins ?? 15, 0, MAX_COINS));
    setTitle('');
    setSubject('language_arts');
    setUnits('');
    setUnitLabel('pages');
    setDelivery('hybrid_companion');
  }, [open, mode, course?.id, enrollment?.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const heading = useMemo(() => {
    if (mode === 'custom') return 'Add Custom Book / Kit';
    if (mode === 'edit') return enrollment?.title ?? course?.title ?? 'Edit Course';
    return course?.title ?? 'Add Course';
  }, [mode, course, enrollment]);

  if (!open) return null;

  const badgeMode = enrollment?.deliveryMode ?? course?.deliveryMode ?? delivery;
  const badge = deliveryBadge(badgeMode);
  const unitsText =
    mode === 'custom'
      ? null
      : formatUnits(
          enrollment?.totalUnits ?? course?.totalUnits ?? null,
          enrollment?.unitLabel ?? course?.unitLabel ?? 'units'
        );
  const canSubmit = mode !== 'custom' || title.trim().length > 0;

  const toggleDay = (day: CurriculumWeekday) => {
    setWeekdays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : WEEKDAY_ORDER.filter((d) => d === day || prev.includes(d))
    );
  };

  const stepPace = (delta: number) => {
    setPace((prev) => {
      if (prev < 1 && delta > 0) return 1;
      if (prev <= 1 && delta < 0) return minPace;
      return clamp(Math.round(prev + delta), minPace, MAX_PACE);
    });
  };

  const handleSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!canSubmit || busy) return;
    const parsedUnits = Number.parseInt(units, 10);
    const values: EnrollSheetValues = {
      weeklyPace: pace,
      weekdays,
      rewardCoins: coins,
    };
    if (mode === 'custom') {
      const finite = Number.isFinite(parsedUnits) && parsedUnits > 0;
      values.customCourse = {
        title: title.trim(),
        subject,
        totalUnits: finite ? parsedUnits : null,
        unitLabel: unitLabel.trim() || 'pages',
        deliveryMode: delivery,
        pacingModel: finite ? 'finite_units' : 'unlimited_skill',
        publisherHint: 'Custom physical workbook / kit',
      };
    }
    void onSubmit(values);
  };

  return (
    <div
      className="gw-modal-backdrop align-bottom cur-sheet-backdrop"
      role="presentation"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget && !busy) onClose();
      }}
    >
      <form
        className="gw-sheet cur-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        data-testid="course-enroll-sheet"
        onSubmit={handleSubmit}
      >
        <div className="gw-sheet-handle" aria-hidden="true" />
        <div className="cur-sheet-head">
          <div className="cur-sheet-title-wrap">
            <h2 className="cur-sheet-title">{heading}</h2>
            <div className="cur-sheet-sub">
              {mode !== 'custom' && (
                <span className={`cur-badge tone-${badge.tone}`}>{badge.label}</span>
              )}
              {unitsText && <span>{unitsText}</span>}
              {childName && <span>· for {childName}</span>}
            </div>
          </div>
          <button
            type="button"
            className="icon-action-btn"
            aria-label="Close"
            onClick={onClose}
            disabled={busy}
          >
            <X size={15} />
          </button>
        </div>

        {mode !== 'custom' && course?.description && (
          <p className="cur-sheet-desc">{course.description}</p>
        )}

        {mode === 'custom' && (
          <div className="cur-sheet-fields">
            <label className="field-label">
              Book or kit title
              <input
                className="field-input"
                type="text"
                value={title}
                maxLength={80}
                placeholder="e.g. Explode the Code Book 2"
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </label>
            <div className="cur-sheet-row2">
              <label className="field-label">
                Subject
                <select
                  className="field-input"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value as CurriculumSubject)}
                >
                  {CURRICULUM_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {CURRICULUM_SUBJECT_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Type
                <select
                  className="field-input"
                  value={delivery}
                  onChange={(e) => setDelivery(e.target.value as CurriculumDeliveryMode)}
                >
                  <option value="hybrid_companion">Physical Workbook</option>
                  <option value="maker_quest">Maker / Craft Kit</option>
                </select>
              </label>
            </div>
            <div className="cur-sheet-row2">
              <label className="field-label">
                Total units (blank = unlimited)
                <input
                  className="field-input"
                  type="number"
                  min={1}
                  max={999}
                  inputMode="numeric"
                  value={units}
                  placeholder="Unlimited"
                  onChange={(e) => setUnits(e.target.value)}
                />
              </label>
              <label className="field-label">
                Unit label
                <input
                  className="field-input"
                  type="text"
                  value={unitLabel}
                  maxLength={24}
                  onChange={(e) => setUnitLabel(e.target.value)}
                />
              </label>
            </div>
          </div>
        )}

        <div className="cur-sheet-block">
          <div className="cur-sheet-label">
            <span>Weekly pace</span>
            <span className="cur-mono">{formatWeeklyPace(pace)}</span>
          </div>
          <div className="cur-stepper">
            <button
              type="button"
              className="icon-action-btn"
              aria-label="Decrease weekly pace"
              disabled={pace <= minPace}
              onClick={() => stepPace(-1)}
            >
              <Minus size={14} />
            </button>
            <input
              type="range"
              className="cur-range"
              min={minPace}
              max={MAX_PACE}
              step={pace < 1 ? minPace : 1}
              value={pace}
              aria-label="Weekly pace"
              onChange={(e) => setPace(Number(e.target.value))}
            />
            <button
              type="button"
              className="icon-action-btn"
              aria-label="Increase weekly pace"
              disabled={pace >= MAX_PACE}
              onClick={() => stepPace(1)}
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="cur-sheet-block">
          <div className="cur-sheet-label">
            <span>School days</span>
            <span className="cur-sheet-hint">
              {weekdays.length === 0 ? 'Auto-spread Mon–Fri' : `${weekdays.length} day(s)`}
            </span>
          </div>
          <div className="cur-day-pills" role="group" aria-label="Weekdays">
            {WEEKDAY_ORDER.map((day) => {
              const on = weekdays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  className={`cur-day-pill ${on ? 'on' : ''}`}
                  aria-pressed={on}
                  onClick={() => toggleDay(day)}
                >
                  {WEEKDAY_LABELS[day]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="cur-sheet-block">
          <div className="cur-sheet-label">
            <span>
              <Coins size={13} /> Coin reward per unit
            </span>
            <span className="cur-mono">+{coins}</span>
          </div>
          <div className="cur-stepper">
            <button
              type="button"
              className="icon-action-btn"
              aria-label="Fewer coins"
              disabled={coins <= 0}
              onClick={() => setCoins((c) => clamp(c - 1, 0, MAX_COINS))}
            >
              <Minus size={14} />
            </button>
            <input
              type="range"
              className="cur-range"
              min={0}
              max={MAX_COINS}
              step={1}
              value={coins}
              aria-label="Coin reward"
              onChange={(e) => setCoins(Number(e.target.value))}
            />
            <button
              type="button"
              className="icon-action-btn"
              aria-label="More coins"
              disabled={coins >= MAX_COINS}
              onClick={() => setCoins((c) => clamp(c + 1, 0, MAX_COINS))}
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="cur-sheet-actions">
          {mode === 'edit' && onUnenroll && (
            <button
              type="button"
              className="btn btn-crimson-ghost btn-sm"
              disabled={busy}
              onClick={() => void onUnenroll()}
            >
              <Trash2 size={13} />
              Unenroll
            </button>
          )}
          <span className="cur-flex-spacer" />
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-emerald btn-sm"
            data-testid="course-enroll-submit"
            disabled={!canSubmit || busy}
          >
            <BookPlus size={14} />
            {busy ? 'Saving…' : mode === 'edit' ? 'Save Changes' : 'Add to Plan'}
          </button>
        </div>
      </form>
    </div>
  );
};
