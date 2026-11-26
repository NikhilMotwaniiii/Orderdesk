'use client';
import { useEffect, useRef, useState } from 'react';
import { Camera, Upload, Trash2 } from 'lucide-react';
import { ApiError, validationMessages } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
interface Upload {
  id: string;
  url: string;
}
export function EvidenceUploader({
  orderId,
  version,
  type,
  onChange,
}: {
  orderId: string;
  version: number;
  type: 'PACKING_PROOF' | 'DELIVERY_PROOF';
  onChange: (ids: string[]) => void;
}) {
  const [files, setFiles] = useState<
      { file: File; url: string; uploaded?: Upload; progress: number; error?: string }[]
    >([]),
    [busy, setBusy] = useState(false);
  const urls = useRef<string[]>([]);
  useEffect(
    () => () => {
      for (const url of urls.current) URL.revokeObjectURL(url);
    },
    [],
  );
  function add(selected: FileList | null) {
    if (!selected) return;
    const incoming = Array.from(selected)
      .slice(0, 3 - files.length)
      .map((file) => {
        const url = URL.createObjectURL(file);
        urls.current.push(url);
        return { file, url, progress: 0 };
      });
    setFiles((previous) => [...previous, ...incoming]);
  }
  async function uploadAll() {
    setBusy(true);
    const next = [...files];
    for (let i = 0; i < next.length; i++) {
      const f = next[i]!;
      if (f.uploaded) continue;
      try {
        const result = await new Promise<Upload>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', `/api/orders/${orderId}/evidence`);
          xhr.timeout = 30000;
          xhr.upload.onprogress = (e) => {
            f.progress = e.lengthComputable ? Math.round((e.loaded / e.total) * 100) : 0;
            setFiles([...next]);
          };
          xhr.onerror = () =>
            reject(new ApiError(0, 'UPLOAD_FAILED', 'Upload failed. Retry this file.'));
          xhr.ontimeout = xhr.onerror;
          xhr.onload = () => {
            let body;
            try {
              body = JSON.parse(xhr.responseText);
            } catch {
              reject(new Error('Unexpected upload response.'));
              return;
            }
            if (xhr.status >= 200 && xhr.status < 300) resolve(body as Upload);
            else
              reject(
                new ApiError(
                  xhr.status,
                  body.error?.code ?? 'UPLOAD_FAILED',
                  body.error?.message ?? 'Upload failed.',
                  body.error?.details,
                  body.requestId,
                ),
              );
          };
          const form = new FormData();
          form.append('expectedVersion', String(version));
          form.append('evidenceType', type);
          form.append('file', f.file);
          xhr.send(form);
        });
        f.uploaded = result;
        f.error = undefined;
        f.progress = 100;
      } catch (error) {
        f.error = [(error as Error).message, ...validationMessages(error as Error)].join(' ');
      }
      setFiles([...next]);
    }
    setBusy(false);
    onChange(next.flatMap((f) => (f.uploaded ? [f.uploaded.id] : [])));
  }
  return (
    <div className="evidence-uploader">
      <div className="evidence-label">
        <strong>
          Photo evidence <span>(optional unless required)</span>
        </strong>
        <small>Up to 3 images · JPEG, PNG or WebP · 5 MB each</small>
      </div>
      <div className="upload-actions">
        <label className="button button-outline button-sm">
          <Upload size={15} />
          Choose photos
          <input
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={busy || files.length >= 3}
            onChange={(e) => add(e.target.files)}
          />
        </label>
        <label className="button button-outline button-sm">
          <Camera size={15} />
          Take a photo
          <input
            className="sr-only"
            type="file"
            accept="image/*"
            capture="environment"
            disabled={busy || files.length >= 3}
            onChange={(e) => add(e.target.files)}
          />
        </label>
      </div>
      {files.map((f, i) => (
        <div className="upload-preview" key={`${f.file.name}-${i}`}>
          <span
            className="upload-thumbnail"
            style={{ backgroundImage: `url("${f.url}")` }}
            role="img"
            aria-label="Evidence preview"
          />
          <div>
            <strong>{f.file.name}</strong>
            <span>{f.uploaded ? 'Uploaded' : (f.error ?? `${f.progress}% uploaded`)}</span>
            {busy && <progress value={f.progress} max={100} />}
          </div>
          <button
            className="icon-button"
            aria-label={`Remove photo ${i + 1}`}
            disabled={busy}
            onClick={() => {
              const remaining = files.filter((_, index) => i !== index);
              setFiles(remaining);
              onChange(remaining.flatMap((f) => (f.uploaded ? [f.uploaded.id] : [])));
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      {files.some((f) => !f.uploaded) && (
        <Button variant="outline" size="sm" disabled={busy} onClick={uploadAll}>
          {busy ? 'Uploading…' : 'Upload selected photos'}
        </Button>
      )}
    </div>
  );
}
