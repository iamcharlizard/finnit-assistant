'use client';

import * as React from 'react';

import type { TransactionCardRename } from './types';

/**
 * The card's name field: opened by the pencil or from outside
 * (`renameRequest`), saved on Enter or blur, cancelled with Escape.
 */
export function useInlineRename(
  rename: TransactionCardRename | undefined,
  merchant: string,
  renameRequest: number,
) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const pencilRef = React.useRef<HTMLButtonElement>(null);
  // Escape cancels; the blur that follows must not save.
  const cancelled = React.useRef(false);

  React.useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  // Asked from outside: open the field (the menu that asked closes first).
  const [handledRequest, setHandledRequest] = React.useState(renameRequest);
  if (renameRequest !== handledRequest) {
    setHandledRequest(renameRequest);
    if (renameRequest > 0 && rename && !editing) {
      cancelled.current = false;
      setDraft(rename.value ?? merchant);
      setFailed(false);
      setEditing(true);
    }
  }

  function startEditing() {
    if (!rename) return;
    cancelled.current = false;
    setDraft(rename.value ?? merchant);
    setFailed(false);
    setEditing(true);
  }

  async function commit() {
    if (!rename || saving || cancelled.current) return;
    const next = draft.trim();
    if (next === (rename.value ?? merchant).trim()) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await rename.onSave(next);
      setEditing(false);
      requestAnimationFrame(() => pencilRef.current?.focus());
    } catch {
      setFailed(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    cancelled.current = true;
    setEditing(false);
    requestAnimationFrame(() => pencilRef.current?.focus());
  }

  function change(value: string) {
    setDraft(value);
    setFailed(false);
  }

  return {
    editing,
    draft,
    saving,
    failed,
    inputRef,
    pencilRef,
    startEditing,
    commit,
    cancel,
    change,
  };
}

export type InlineRename = ReturnType<typeof useInlineRename>;
