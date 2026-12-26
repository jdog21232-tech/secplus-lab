import { CheckCircle2, Circle, Lightbulb, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { TerminalLabData } from '../../data/labs/terminalLabs';
import { complete, execute, gradeObjectives, nextHint, prompt, type TermState } from '../../engines/terminal';
import { ScenarioText } from '../ui';

interface Line {
  kind: 'cmd' | 'out' | 'hint' | 'sys';
  text: string;
  prompt?: string;
}

const WELCOME: Line = { kind: 'sys', text: 'Simulated lab shell. Nothing here touches a real system. Type "help" for commands, "hint" for a nudge, Tab to complete, ↑ for history.' };

export default function TerminalLabView({ lab, onComplete }: { lab: TerminalLabData; onComplete: (hintsUsed: number) => void }) {
  const [state, setState] = useState<TermState>(() => lab.build());
  const [lines, setLines] = useState<Line[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [recall, setRecall] = useState<number | null>(null);
  const [hintsUsed, setHintsUsed] = useState<Record<string, number>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reported = useRef(false);

  const grade = useMemo(() => gradeObjectives(lab.objectives, state), [lab, state]);
  const totalHints = Object.values(hintsUsed).reduce((a, b) => a + b, 0);
  const typed = useMemo(() => state.history.map((h) => h.line), [state.history]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [lines]);

  useEffect(() => {
    if (grade.complete && !reported.current) {
      reported.current = true;
      onComplete(totalHints);
    }
  }, [grade.complete, onComplete, totalHints]);

  const showHint = () => {
    const h = nextHint(lab.objectives, state, hintsUsed);
    if (!h) {
      setLines((l) => [...l, { kind: 'hint', text: 'Every objective is complete. Nothing left to hint at.' }]);
      return;
    }
    setHintsUsed((u) => ({ ...u, [h.objectiveId]: Math.min((u[h.objectiveId] ?? 0) + 1, h.total) }));
    const objective = lab.objectives.find((o) => o.id === h.objectiveId);
    setLines((l) => [...l, { kind: 'hint', text: `Hint ${h.index + 1}/${h.total} for "${objective?.text}"\n${h.hint}` }]);
  };

  const submit = () => {
    const line = input;
    const p = prompt(state);
    setInput('');
    setRecall(null);
    if (line.trim() === '') {
      setLines((l) => [...l, { kind: 'cmd', text: '', prompt: p }]);
      return;
    }
    if (line.trim() === 'hint') {
      setLines((l) => [...l, { kind: 'cmd', text: line, prompt: p }]);
      showHint();
      return;
    }
    const result = execute(state, line);
    setState(result.state);
    setLines((l) => {
      const next: Line[] = result.clear ? [] : [...l, { kind: 'cmd', text: line, prompt: p }];
      if (result.output !== '') next.push({ kind: 'out', text: result.output });
      return next.slice(-400);
    });
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (typed.length === 0) return;
      const idx = recall === null ? typed.length - 1 : Math.max(0, recall - 1);
      setRecall(idx);
      setInput(typed[idx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (recall === null) return;
      const idx = recall + 1;
      if (idx >= typed.length) {
        setRecall(null);
        setInput('');
      } else {
        setRecall(idx);
        setInput(typed[idx]);
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const options = complete(state, input);
      if (options.length === 1) {
        const cut = input.lastIndexOf(' ') + 1;
        setInput(input.slice(0, cut) + options[0] + (options[0].endsWith('/') ? '' : ' '));
      } else if (options.length > 1) {
        setLines((l) => [...l, { kind: 'sys', text: options.slice(0, 40).join('  ') }]);
      }
    } else if (e.key === 'l' && e.ctrlKey) {
      e.preventDefault();
      setLines([]);
    }
  };

  const reset = () => {
    setState(lab.build());
    setLines([WELCOME, { kind: 'sys', text: 'Lab environment reset to its starting state.' }]);
    setInput('');
    setHintsUsed({});
    inputRef.current?.focus();
  };

  return (
    <div className="space-y-5">
      <ScenarioText lines={lab.intro} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="Terminal" className="overflow-hidden rounded-xl border border-ink-600 bg-black shadow-[0_0_0_1px_rgba(16,185,129,0.08)]">
          <div className="flex items-center justify-between border-b border-ink-700 bg-ink-900 px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-ink-600" />
              <span className="h-2.5 w-2.5 rounded-full bg-ink-600" />
              <span className="h-2.5 w-2.5 rounded-full bg-accent" />
              <span className="ml-2 font-mono text-xs text-gray-400">{prompt(state).split(':')[0]}</span>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={showHint} className="btn-ghost min-h-[30px] px-2.5 text-xs">
                <Lightbulb size={14} aria-hidden /> Hint
              </button>
              <button type="button" onClick={reset} className="btn-ghost min-h-[30px] px-2.5 text-xs">
                <RotateCcw size={14} aria-hidden /> Reset
              </button>
            </div>
          </div>
          <div ref={scrollRef} onClick={() => inputRef.current?.focus()} className="h-[420px] cursor-text overflow-y-auto px-3 py-3 font-mono text-[13px] leading-relaxed sm:h-[480px]" aria-live="polite">
            {lines.map((l, i) => (
              <div key={i} className="whitespace-pre-wrap break-words">
                {l.kind === 'cmd' && (
                  <>
                    <span className="text-accent">{l.prompt}</span> <span className="text-white">{l.text}</span>
                  </>
                )}
                {l.kind === 'out' && <span className="text-gray-300">{l.text}</span>}
                {l.kind === 'sys' && <span className="text-gray-500">{l.text}</span>}
                {l.kind === 'hint' && <span className="block border-l-2 border-amber-400 pl-2 text-amber-200">{l.text}</span>}
              </div>
            ))}
            <div className="flex items-baseline gap-2">
              <label htmlFor="term-input" className="shrink-0 text-accent">
                {prompt(state)}
              </label>
              <input
                id="term-input"
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKey}
                className="min-w-0 flex-1 border-0 bg-transparent p-0 font-mono text-[13px] text-white caret-accent outline-none focus:outline-none focus-visible:outline-none"
                style={{ outline: 'none' }}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Terminal command input"
              />
            </div>
          </div>
        </section>

        <aside className="card h-fit p-4">
          <div className="flex items-center justify-between">
            <p className="label">Objectives</p>
            <span className="font-mono text-xs text-gray-300">
              {grade.done}/{grade.total}
            </span>
          </div>
          <ol className="mt-3 space-y-3">
            {grade.statuses.map((o, i) => (
              <li key={o.id} className="flex gap-2.5 text-sm">
                {o.done ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-accent" aria-label="Done" /> : <Circle size={18} className="mt-0.5 shrink-0 text-ink-600" aria-label="Not done" />}
                <span className={o.done ? 'text-gray-400' : 'text-gray-100'}>
                  <span className="font-mono text-xs text-gray-500">{i + 1}. </span>
                  {o.text}
                </span>
              </li>
            ))}
          </ol>
          {grade.complete ? (
            <p className="mt-4 rounded-lg border border-accent/50 bg-accent/10 px-3 py-2 text-sm text-emerald-100">
              Lab complete{totalHints === 0 ? ' with no hints.' : ` using ${totalHints} hint${totalHints === 1 ? '' : 's'}.`} Objectives are checked against the machine state, so you can keep exploring.
            </p>
          ) : (
            <p className="mt-4 text-xs leading-relaxed text-gray-400">Objectives tick themselves as the simulated system reaches the required state. There is more than one valid way to get there.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
