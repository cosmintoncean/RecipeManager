import { useEffect, useState } from 'react';
import { Button } from './kit.tsx';
import { speechDownload, speechRemove, speechStatus, type SpeechStatus } from '../platform.ts';

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;

/** Shows whether the speech model is on this computer, and downloads or removes it on request. */
export function SpeechModel({ onChange }: { onChange?: (installed: boolean) => void }) {
  const [status, setStatus] = useState<SpeechStatus | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [problem, setProblem] = useState('');

  const refresh = () => speechStatus().then((s) => { setStatus(s); onChange?.(s.installed); }).catch(() => {});
  useEffect(() => { refresh(); }, []);

  const download = async () => {
    setProblem('');
    setProgress({ done: 0, total: status?.sizeBytes ?? 1 });
    try {
      await speechDownload((done, total) => setProgress({ done, total }));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
    setProgress(null);
    refresh();
  };

  if (!status) return null;
  return (
    <div className="w-full">
      {status.installed ? (
        <div className="flex flex-wrap items-center gap-3">
          <span>Speech model installed ({megabytes(status.sizeBytes)}).</span>
          <Button onClick={() => speechRemove().then(refresh).catch((e) => setProblem(String(e)))}>Remove it</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button icon="download" disabled={!!progress} onClick={download}>Download speech model ({megabytes(status.sizeBytes)})</Button>
          {progress && <span role="status" className="tabular-nums text-muted">{Math.round((progress.done / progress.total) * 100)}%</span>}
        </div>
      )}
      {problem && <p role="alert" className="mt-2 text-danger">{problem}</p>}
    </div>
  );
}
