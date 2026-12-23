import { useState } from 'react';
import { Button } from '@null-ai/design-tokens/ui';
import { useSessionArtifactsQuery, useSessionImages } from '@modules/sessions';
import { fetchApi } from '@shared/api';
import { describeError } from '@shared/lib/apiError';
import { saveBlob } from '@shared/lib/saveBlob';
import { toastService } from '@shared/services/toastService';
import { Markdown } from '@shared/ui/Markdown';

/** "Web shop, yearly test" → "Web shop yearly test": a name every system accepts for a file. */
const fileName = (title: string): string =>
  title.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 80).trim() || 'Security assessment';

/** The report of an assessment, to read here and to take along. */
export function ReportTab({ sessionId, title, markdown }: { sessionId: string; title: string; markdown: string }) {
  const [isMakingPdf, setIsMakingPdf] = useState(false);
  const { data: artifacts } = useSessionArtifactsQuery(sessionId, { staleTime: 60_000 });
  const findImage = useSessionImages(sessionId, artifacts);

  const downloadPdf = async () => {
    setIsMakingPdf(true);
    try {
      const { data } = await fetchApi.get<Blob>(`/ai-agent/sessions/${sessionId}/report/pdf`, { responseType: 'blob' });
      saveBlob(data, `${fileName(title)}.pdf`);
    } catch (error) {
      toastService.error('Could not make the PDF', describeError(error));
    } finally {
      setIsMakingPdf(false);
    }
  };

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-center gap-3 border-b border-border/60 pb-5">
        <Button onClick={() => void downloadPdf()} disabled={isMakingPdf}>
          {isMakingPdf ? 'Making the PDF' : 'Download PDF'}
        </Button>
        <Button
          variant="outline"
          onClick={() => saveBlob(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }), `${fileName(title)}.md`)}
        >
          Download Markdown
        </Button>
      </div>
      <Markdown text={markdown} findImage={findImage} />
    </div>
  );
}
