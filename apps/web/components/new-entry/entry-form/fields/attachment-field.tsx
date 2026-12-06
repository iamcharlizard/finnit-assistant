'use client';

import { useTranslations } from 'next-intl';

import { FileDropzone } from '@finnit/ui/components/ui/file-dropzone';
import { Label } from '@finnit/ui/components/ui/label';

import { MAX_UPLOAD_BYTES } from '@/lib/files/routes';
import { ATTACHMENT_ACCEPT } from '@finnit/core/new-entry/errors';

/** "Comprobante (opcional)": a photo or PDF uploaded after saving. */
export function AttachmentField({
  file,
  onFileChange,
}: {
  file: File | null;
  onFileChange: (file: File | null) => void;
}) {
  const t = useTranslations('newEntry');
  return (
    <div className="flex flex-col gap-1">
      <Label>{t('fields.attachment')}</Label>
      <FileDropzone
        accept={ATTACHMENT_ACCEPT}
        maxSizeBytes={MAX_UPLOAD_BYTES}
        value={file ? [file] : []}
        onChange={(files) => onFileChange(files[0] ?? null)}
        title={t('fields.attachmentTitle')}
        description={t('fields.attachmentHint')}
        dragActiveText={t('fields.attachmentDragActive')}
        removeLabel={(name) => t('fields.attachmentRemove', { name })}
        tooLargeText={(name, max) =>
          t('fields.attachmentTooLarge', { name, max })
        }
        wrongTypeText={(name) => t('fields.attachmentWrongType', { name })}
        className="[&>button]:min-h-24 [&>button]:py-4"
      />
    </div>
  );
}
