import React, { useEffect, useRef, useState } from 'react'
import {
  FileText,
  Image as ImageIcon,
  Paperclip,
  Download,
  Eye,
  UploadCloud,
  Loader2,
  AlertTriangle,
  AlertCircle,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ticketsApi, normalizeBlobTicketError, normalizeTicketError } from '@/api/tickets'
import {
  ACCEPT_FILE_ATTR,
  formatFileSize,
  formatRelativeTime,
  validateClientFiles,
} from '@/lib/ticketConstants'

function AttachmentIcon({ contentType }) {
  if (contentType?.startsWith('image/')) {
    return <ImageIcon className="w-4 h-4 text-emerald-700 shrink-0" />
  }
  if (contentType === 'application/pdf') {
    return <FileText className="w-4 h-4 text-rose-700 shrink-0" />
  }
  return <Paperclip className="w-4 h-4 text-stone-500 shrink-0" />
}

export default function TicketAttachments({
  ticketId,
  attachments = [],
  canAccess = false,
  onUploaded,
}) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [busyId, setBusyId] = useState(null)

  // Preview lightbox state
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewAtt, setPreviewAtt] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const closePreview = (nextOpen) => {
    setPreviewOpen(nextOpen)
    if (!nextOpen && previewUrl) {
      URL.revokeObjectURL(previewUrl)
      setPreviewUrl(null)
      setPreviewError('')
      setPreviewAtt(null)
    }
  }

  const handleUpload = async (fileList) => {
    setUploadError('')
    setActionError('')
    const selected = Array.from(fileList || [])
    if (selected.length === 0) return

    const check = validateClientFiles(selected)
    if (!check.valid) {
      setUploadError(check.errors.join(' '))
      return
    }

    setUploading(true)
    try {
      const added = await ticketsApi.uploadAttachments(ticketId, selected)
      onUploaded?.(added)
    } catch (err) {
      setUploadError(normalizeTicketError(err, 'Failed to upload attachment(s).').message)
    } finally {
      setUploading(false)
    }
  }

  const handlePreview = async (att) => {
    setActionError('')
    setPreviewError('')
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
      setPreviewUrl(null)
    }
    setPreviewAtt(att)
    setPreviewOpen(true)
    setPreviewLoading(true)
    try {
      const { blob } = await ticketsApi.fetchAttachmentBlob(ticketId, att.attachmentId, true)
      const url = URL.createObjectURL(blob)
      setPreviewUrl(url)
    } catch (err) {
      const parsed = await normalizeBlobTicketError(err, 'Unable to preview attachment.')
      setPreviewError(parsed.message)
    } finally {
      setPreviewLoading(false)
    }
  }

  const handleDownload = async (att) => {
    setActionError('')
    setBusyId(att.attachmentId)
    try {
      const { blob } = await ticketsApi.fetchAttachmentBlob(ticketId, att.attachmentId, false)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = att.originalFilename || 'attachment'
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      const parsed = await normalizeBlobTicketError(err, 'Failed to download attachment.')
      setActionError(parsed.message)
    } finally {
      setBusyId(null)
    }
  }

  if (!canAccess) {
    return (
      <div className="p-3 rounded-md bg-stone-50 border border-gh-border text-xs text-stone-500">
        Attachments are only accessible to the ticket creator and current assignee ({attachments.length} stored).
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {uploadError && (
        <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
          <span>{uploadError}</span>
        </div>
      )}
      {actionError && (
        <div className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>{actionError}</span>
        </div>
      )}

      {attachments.length === 0 ? (
        <p className="text-xs text-stone-400 italic">No attachments uploaded yet.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {attachments.map((att) => (
            <div
              key={att.attachmentId}
              className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-gh-border bg-white hover:border-gh-borderDark transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-md bg-stone-50 border border-stone-200/80 flex items-center justify-center shrink-0">
                  <AttachmentIcon contentType={att.contentType} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-stone-800 truncate" title={att.originalFilename}>
                    {att.originalFilename}
                  </div>
                  <div className="text-[10px] text-stone-400 truncate">
                    {formatFileSize(att.fileSize)} · {att.uploadedBy} · {formatRelativeTime(att.uploadedAt)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {att.previewable && (
                  <button
                    type="button"
                    onClick={() => handlePreview(att)}
                    className="p-1.5 rounded-md text-stone-500 hover:text-gh-greenDark hover:bg-gh-greenLight transition-colors"
                    title="Preview"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDownload(att)}
                  disabled={busyId === att.attachmentId}
                  className="p-1.5 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors disabled:opacity-50"
                  title="Download"
                >
                  {busyId === att.attachmentId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload strip */}
      <div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT_FILE_ATTR}
          className="hidden"
          onChange={(e) => {
            handleUpload(e.target.files)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-dashed border-gh-borderDark bg-stone-50/50 hover:bg-stone-50 hover:border-gh-green/60 text-xs font-medium text-stone-600 hover:text-gh-greenDark transition-colors disabled:opacity-50"
        >
          {uploading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Uploading...</span>
            </>
          ) : (
            <>
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Add attachment(s) · max 10 MB/file</span>
            </>
          )}
        </button>
      </div>

      {/* Preview Lightbox Modal */}
      <Dialog open={previewOpen} onOpenChange={closePreview}>
        <DialogContent className="sm:max-w-3xl bg-white border-gh-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-stone-900 truncate pr-8">
              {previewAtt?.originalFilename || 'Attachment Preview'}
            </DialogTitle>
            <DialogDescription className="text-[11px] text-stone-400">
              {previewAtt ? `${formatFileSize(previewAtt.fileSize)} · ${previewAtt.contentType}` : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-[280px] max-h-[68vh] flex items-center justify-center bg-stone-50 border border-gh-border rounded-lg overflow-hidden">
            {previewLoading ? (
              <div className="flex flex-col items-center gap-2 text-stone-500 text-xs">
                <Loader2 className="w-5 h-5 animate-spin text-gh-green" />
                <span>Loading preview...</span>
              </div>
            ) : previewError ? (
              <div className="p-6 text-center max-w-sm space-y-2">
                <AlertTriangle className="w-7 h-7 mx-auto text-amber-600" />
                <p className="text-xs font-medium text-stone-800">{previewError}</p>
              </div>
            ) : previewUrl && previewAtt?.contentType?.startsWith('image/') ? (
              <img
                src={previewUrl}
                alt={previewAtt.originalFilename}
                className="max-h-[65vh] w-auto object-contain"
              />
            ) : previewUrl && previewAtt?.contentType === 'application/pdf' ? (
              <iframe
                src={previewUrl}
                title={previewAtt.originalFilename}
                className="w-full h-[65vh] border-0 bg-white"
              />
            ) : null}
          </div>

          {previewAtt && !previewError && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleDownload(previewAtt)}
                className="btn-secondary"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
