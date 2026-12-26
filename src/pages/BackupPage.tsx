import { Download, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Callout, PageHeader } from '../components/ui';
import { exportProgress, importProgress, type Progress } from '../engines/storage';
import { useStore } from '../lib/store';

const describe = (p: Progress) =>
  `${Object.keys(p.labs).length} labs, ${Object.keys(p.pbqs).length} PBQs, ${Object.values(p.projects).filter((x) => x.completedAt).length} projects built, ${p.attempts.length} quiz and exam attempts`;

export default function BackupPage() {
  const { progress, replaceProgress, resetProgress } = useStore();
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, setPending] = useState<Progress | null>(null);
  const [notice, setNotice] = useState('');
  const [resetArmed, setResetArmed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([exportProgress(progress)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `secplus-lab-progress-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setNotice('Backup file downloaded.');
  };

  const check = (json: string) => {
    setNotice('');
    setPending(null);
    const result = importProgress(json);
    if (result.ok) {
      setErrors([]);
      setPending(result.data);
    } else {
      setErrors(result.errors);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2_000_000) {
      setErrors(['That file is larger than 2 MB, which is far bigger than any backup this app writes.']);
      return;
    }
    const content = await file.text();
    setText(content);
    check(content);
    if (fileInput.current) fileInput.current.value = '';
  };

  return (
    <>
      <PageHeader eyebrow="Your data" title="Backup and restore">
        Progress lives only in this browser's local storage: nothing is sent to a server and there is no account. Export a file to move to another device or to keep a safety copy.
      </PageHeader>

      {notice && (
        <div className="mb-5">
          <Callout tone="success">{notice}</Callout>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5" aria-label="Export">
          <h2 className="text-lg font-semibold text-white">Export JSON</h2>
          <p className="mt-1 text-sm text-gray-300">Currently stored: {describe(progress)}.</p>
          <p className="mt-1 text-xs text-gray-500">Last change {new Date(progress.updatedAt).toLocaleString()}</p>
          <button type="button" className="btn-primary mt-4" onClick={download}>
            <Download size={16} aria-hidden /> Download backup file
          </button>
        </section>

        <section className="card p-5" aria-label="Import">
          <h2 className="text-lg font-semibold text-white">Import JSON</h2>
          <p className="mt-1 text-sm text-gray-300">Choose a backup file or paste its contents. It is checked against the expected format before anything is replaced.</p>
          <input ref={fileInput} type="file" accept="application/json,.json" className="sr-only" id="import-file" onChange={(e) => void onFile(e.target.files?.[0])} />
          <label htmlFor="import-file" className="btn-ghost mt-4 cursor-pointer">
            <Upload size={16} aria-hidden /> Choose a file
          </label>
          <label htmlFor="import-text" className="label mt-4 block">
            or paste here
          </label>
          <textarea
            id="import-text"
            className="field mt-1 h-32 font-mono text-xs"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPending(null);
              setErrors([]);
            }}
            spellCheck={false}
            placeholder='{"app":"secplus-lab","version":1,...}'
          />
          <button type="button" className="btn-ghost mt-2" disabled={!text.trim()} onClick={() => check(text)}>
            Check this backup
          </button>

          {errors.length > 0 && (
            <div className="mt-3">
              <Callout tone="error" title="This backup cannot be imported">
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {errors.slice(0, 8).map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                  {errors.length > 8 && <li>and {errors.length - 8} more problems</li>}
                </ul>
                <p className="mt-2">Nothing was changed.</p>
              </Callout>
            </div>
          )}
          {pending && (
            <div className="mt-3">
              <Callout tone="warn" title="Valid backup. Replace what is stored now?">
                <p>Backup contains: {describe(pending)}.</p>
                <p>Stored now: {describe(progress)}.</p>
                <span className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      replaceProgress(pending);
                      setPending(null);
                      setText('');
                      setNotice('Backup restored. Your dashboard now shows the imported progress.');
                    }}
                  >
                    Replace my progress
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setPending(null)}>
                    Cancel
                  </button>
                </span>
              </Callout>
            </div>
          )}
        </section>
      </div>

      <section className="card mt-5 p-5" aria-label="Reset">
        <h2 className="text-lg font-semibold text-white">Start over</h2>
        <p className="mt-1 text-sm text-gray-300">Erases all progress stored in this browser. Export a backup first if you might want it back.</p>
        {resetArmed ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                resetProgress();
                setResetArmed(false);
                setNotice('All progress erased.');
              }}
            >
              <Trash2 size={16} aria-hidden /> Yes, erase everything
            </button>
            <button type="button" className="btn-ghost" onClick={() => setResetArmed(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <button type="button" className="btn-ghost mt-3" onClick={() => setResetArmed(true)}>
            Erase all progress…
          </button>
        )}
      </section>
    </>
  );
}
