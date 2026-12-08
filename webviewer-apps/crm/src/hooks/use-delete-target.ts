import { useCallback, useMemo, useState } from "react";

/**
 * The record a confirmation dialog is about, kept after the dialog closes so
 * its text holds still while it animates out. Returns the record, a function
 * that asks to delete one, and the props for the dialog itself.
 */
export const useDeleteTarget = <T>() => {
  const [target, setTarget] = useState<T>();
  const [open, setOpen] = useState(false);
  const confirm = useCallback((next: T) => {
    setTarget(next);
    setOpen(true);
  }, []);
  const dialog = useMemo(() => ({ onOpenChange: setOpen, open }), [open]);
  return [target, confirm, dialog] as const;
};
