/** What the ingestion pipeline extracted from the current resume, with skills editable. */
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import { Badge, Button, Card } from './ui';

interface CurrentResume {
  id: string;
  version?: number;
  name?: string;
  title?: string;
  summary?: string;
  skills?: string[];
  projects?: string[];
  experience?: string[];
  education?: string[];
  achievements?: string[];
}

function Section({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-white/40">{title}</p>
      <ul className="mt-1.5 space-y-1 text-sm text-white/80">
        {items.map((item, i) => (
          <li key={`${i}-${item}`} className="leading-snug">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ResumeReview() {
  const [resume, setResume] = useState<CurrentResume | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [skillsText, setSkillsText] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<{ resume: CurrentResume | null }>('/api/resume/current')
      .then(({ resume: r }) => {
        setResume(r);
        setSkillsText((r?.skills ?? []).join(', '));
      })
      .catch(() => setResume(null))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const save = async () => {
    if (!resume) return;
    const skills = skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 100);
    try {
      await apiFetch(`/api/resume/${resume.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ skills, expectedVersion: resume.version ?? 1 }),
      });
      setNote('Saved. New interviews use the updated skills.');
      setEditing(false);
      load();
    } catch (e) {
      setNote((e as Error).message);
    }
  };

  return (
    <Card className="space-y-4 p-5" id="resume">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Resume</h2>
          <p className="text-sm text-white/60">
            What NERV extracted from your PDF. The interviewer only asks about what is here.
          </p>
        </div>
        {resume && !editing && (
          <Button size="sm" variant="secondary" className="shrink-0 whitespace-nowrap" onClick={() => setEditing(true)}>
            Edit skills
          </Button>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-white/50">Loading…</p>
      ) : !resume ? (
        <p className="text-sm text-white/60">No resume yet. Upload one from the dashboard.</p>
      ) : (
        <>
          {(resume.name || resume.title) && (
            <div>
              <p className="text-lg font-semibold text-white">{resume.name}</p>
              {resume.title && <p className="text-sm text-white/60">{resume.title}</p>}
            </div>
          )}
          {editing ? (
            <div className="space-y-2">
              <label className="block text-sm text-white/70" htmlFor="skills-edit">
                Skills, comma separated
              </label>
              <textarea
                id="skills-edit"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
                rows={4}
                className="w-full rounded-lg border border-border bg-input-bg p-3 text-sm text-white"
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void save()}>
                  Save skills
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {(resume.skills ?? []).map((s) => (
                <Badge key={s} variant="outline">
                  {s}
                </Badge>
              ))}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Section title="Experience" items={resume.experience} />
            <Section title="Projects" items={resume.projects} />
            <Section title="Education" items={resume.education} />
            <Section title="Achievements" items={resume.achievements} />
          </div>
        </>
      )}
      {note && (
        <p className="text-sm text-white/70" role="status">
          {note}
        </p>
      )}
    </Card>
  );
}
