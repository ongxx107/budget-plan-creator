import { REPORT_FORMATS, REPORT_FORMAT_LABELS, type ReportFormat } from '@budget-plan/shared';
import { useState } from 'react';
import { ApiError, saveFile, type ReportFile } from '../api.ts';
import { Icon } from '../components/Icon.tsx';

interface ReportDownloadsProps {
  /** Asks the server for the report: of the plan on screen, or of a saved version. */
  getFile: (format: ReportFormat) => Promise<ReportFile>;
  /** The advisor is still writing: a report downloaded now would not have its part. */
  advisorPending: boolean;
}

/** Download buttons for the report in each format. */
export function ReportDownloads({ getFile, advisorPending }: ReportDownloadsProps) {
  const [busy, setBusy] = useState<ReportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function download(format: ReportFormat): Promise<void> {
    if (busy) return;
    setBusy(format);
    setError(null);
    try {
      saveFile(await getFile(format));
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'The report could not be created. Try again.',
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="downloads">
      <div className="downloads-row" role="group" aria-label="Download report">
        <span className="downloads-label">
          <Icon name="download" />
          Report
        </span>
        {REPORT_FORMATS.map((format) => (
          <button
            key={format}
            type="button"
            className="button"
            aria-disabled={busy !== null}
            aria-label={`Download report as ${REPORT_FORMAT_LABELS[format]}`}
            onClick={() => void download(format)}
          >
            {busy === format ? 'Preparing…' : REPORT_FORMAT_LABELS[format]}
          </button>
        ))}
      </div>
      {advisorPending && !error && (
        <p className="downloads-note">
          The AI advice is still being written. A report downloaded now is rule-based.
        </p>
      )}
      {error && (
        <p className="downloads-note downloads-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
