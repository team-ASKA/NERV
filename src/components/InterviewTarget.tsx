/**
 * The candidate's interview target: experience, role, company type and focus
 * areas. Saved to the profile; every new interview snapshots it, and the
 * interviewer and report calibrate to it.
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import type { CandidateProfile } from '../../shared/interview';
import { Button, Card, Input } from './ui';
import { COMPANY_TYPES, EXPERIENCE_LEVELS, FOCUS_AREAS } from '../lib/candidateProfile';


const selectClass = 'mt-1.5 h-10 w-full rounded-[10px] border border-border bg-input-bg px-3 text-sm text-white';

export function InterviewTarget() {
  const [target, setTarget] = useState<CandidateProfile>({});
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<{ candidate: CandidateProfile | null }>('/api/profile')
      .then((p) => setTarget(p.candidate ?? {}))
      .catch(() => undefined);
  }, []);

  const toggleFocus = (area: string) => {
    setNote(null);
    setTarget((t) => {
      const cur = t.focusAreas ?? [];
      return { ...t, focusAreas: cur.includes(area) ? cur.filter((a) => a !== area) : [...cur, area] };
    });
  };

  const save = async () => {
    setSaving(true);
    setNote(null);
    try {
      await apiFetch('/api/profile', { method: 'PATCH', body: JSON.stringify({ candidate: target }) });
      setNote('Saved. Your next interview is calibrated to this.');
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4 p-5" id="target">
      <div>
        <h2 className="font-semibold">Interview target</h2>
        <p className="text-sm text-white/60">
          The interviewer pitches difficulty and topics to this, and your report judges readiness against it.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-white/80">
          Experience
          <select
            className={selectClass}
            value={target.experience ?? ''}
            onChange={(e) => setTarget((t) => ({ ...t, experience: e.target.value || undefined }))}
          >
            <option value="">Not set</option>
            {EXPERIENCE_LEVELS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-white/80">
          Target company type
          <select
            className={selectClass}
            value={target.targetCompanyType ?? ''}
            onChange={(e) => setTarget((t) => ({ ...t, targetCompanyType: e.target.value || undefined }))}
          >
            <option value="">Not set</option>
            {COMPANY_TYPES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Input
        label="Target role"
        placeholder="e.g. Backend engineer"
        value={target.targetRole ?? ''}
        maxLength={120}
        onChange={(e) => setTarget((t) => ({ ...t, targetRole: e.target.value || undefined }))}
      />
      <fieldset>
        <legend className="text-sm text-white/80">Focus areas</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {FOCUS_AREAS.map((area) => {
            const on = target.focusAreas?.includes(area) ?? false;
            return (
              <button
                key={area}
                type="button"
                aria-pressed={on}
                onClick={() => toggleFocus(area)}
                className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${
                  on ? 'border-white bg-white text-black' : 'border-border text-white/80 hover:border-white/40'
                }`}
              >
                {area}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="flex items-center gap-3">
        <Button onClick={() => void save()} loading={saving}>
          Save target
        </Button>
        {note && (
          <p className="text-sm text-white/70" role="status">
            {note}
          </p>
        )}
      </div>
    </Card>
  );
}
