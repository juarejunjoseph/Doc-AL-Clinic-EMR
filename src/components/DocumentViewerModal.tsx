import React, { useEffect, useState } from 'react';
import { ExternalLink, FileText, Trash2, X } from 'lucide-react';
import type { ScannedDocumentRecord } from '../types/clinic.ts';
import { authFetch } from '../lib/authClient.ts';

interface DocumentViewerModalProps {
  document: ScannedDocumentRecord;
  onClose: () => void;
  onConfirmDelete: (doc: ScannedDocumentRecord) => Promise<void>;
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  document,
  onClose,
  onConfirmDelete,
}) => {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (document.localFilePath) {
      setIsLoadingFile(true);
      authFetch(`/api/files/${encodeURIComponent(document.localFilePath)}`)
        .then((res) => (res.ok ? res.blob() : null))
        .then((blob) => {
          if (!active || !blob) return;
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setIsLoadingFile(false);
        });
    } else if (document.previewDataUrl) {
      setObjectUrl(document.previewDataUrl);
    }

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [document]);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await onConfirmDelete(document);
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  const isPdf = document.mimeType === 'application/pdf';

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] bg-slate-900/70 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-300 w-full max-w-4xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
          <div>
            <h2 className="text-base font-bold">{document.documentName}</h2>
            <p className="text-xs text-blue-100">
              {document.documentType} · Uploaded by {document.uploadedBy}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close document viewer"
            onClick={onClose}
            className="p-1.5 hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-5 flex items-center justify-center min-h-[340px]">
          {isLoadingFile ? (
            <p className="text-sm font-semibold text-slate-600">Loading document from server storage...</p>
          ) : objectUrl ? (
            isPdf ? (
              <iframe
                src={objectUrl}
                title={document.documentName}
                className="w-full h-[65vh] border border-slate-300 bg-white"
              />
            ) : (
              <img
                src={objectUrl}
                alt={document.documentName}
                className="max-w-full max-h-[65vh] border border-slate-300 bg-white object-contain"
              />
            )
          ) : (
            <div className="bg-white border border-slate-200 p-8 text-center max-w-md">
              <FileText className="w-10 h-10 text-[#0B3B8C] mx-auto mb-3" />
              <p className="font-bold text-slate-900 text-base">{document.documentName}</p>
              <p className="text-sm text-slate-600 mt-1">
                Document preview could not be loaded.
              </p>
            </div>
          )}
        </div>

        {confirmingDelete && (
          <div className="px-5 py-3.5 bg-red-50 border-t border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm font-semibold text-red-900">
              Confirm removing "{document.documentName}" from patient chart and server storage?
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDelete}
                className="px-4 py-1.5 text-xs font-bold bg-red-700 text-white hover:bg-red-800 cursor-pointer"
              >
                {isDeleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}

        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 border border-red-300 hover:bg-red-50 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete Scan</span>
          </button>

          <div className="flex items-center gap-3">
            {objectUrl && (
              <a
                href={objectUrl}
                download={document.documentName}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#0077C8] text-white hover:bg-[#0B3B8C]"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Download File</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold bg-slate-100 border border-slate-300 text-slate-800 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
