import { useNavigate } from "@tanstack/react-router";
import { createContext, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { ActivityFormDialog } from "@/features/activities/activity-form-dialog";
import type { ActivityFormValues } from "@/features/activities/activity-form-values";
import type { ActivityItem } from "@/features/activities/api";
import { ContactFormDialog } from "@/features/contacts/contact-form-dialog";
import type { ContactFormValues } from "@/features/contacts/contact-form-values";
import type { ContactItem } from "@/features/contacts/types";
import type { DealItem } from "@/features/deals/api";
import { DealFormDialog } from "@/features/deals/deal-form-dialog";
import type { DealFormValues } from "@/features/deals/deal-form-values";

interface CrmActions {
  newContact: (prefill?: Partial<ContactFormValues>) => void;
  editContact: (contact: ContactItem) => void;
  newDeal: (prefill?: Partial<DealFormValues>) => void;
  editDeal: (deal: DealItem) => void;
  /** Log something that happened, or plan it with `{ done: false }`. */
  logActivity: (prefill?: Partial<ActivityFormValues>) => void;
  editActivity: (activity: ActivityItem) => void;
}

const CrmActionsContext = createContext<CrmActions | null>(null);

interface DialogState<TRecord, TPrefill> {
  open: boolean;
  record?: TRecord;
  prefill?: TPrefill;
}

/**
 * Owns the contact, deal and activity dialogs, so any screen, the header and
 * the command palette can open them without each mounting its own copy.
 */
export const CrmActionsProvider = ({ children }: { children: ReactNode }) => {
  const navigate = useNavigate();
  const [contactDialog, setContactDialog] = useState<
    DialogState<ContactItem, Partial<ContactFormValues>>
  >({ open: false });
  const [dealDialog, setDealDialog] = useState<
    DialogState<DealItem, Partial<DealFormValues>>
  >({ open: false });
  const [activityDialog, setActivityDialog] = useState<
    DialogState<ActivityItem, Partial<ActivityFormValues>>
  >({ open: false });

  const actions = useMemo<CrmActions>(
    () => ({
      editActivity: (record) => setActivityDialog({ open: true, record }),
      editContact: (record) => setContactDialog({ open: true, record }),
      editDeal: (record) => setDealDialog({ open: true, record }),
      logActivity: (prefill) => setActivityDialog({ open: true, prefill }),
      newContact: (prefill) => setContactDialog({ open: true, prefill }),
      newDeal: (prefill) => setDealDialog({ open: true, prefill }),
    }),
    []
  );

  return (
    <CrmActionsContext.Provider value={actions}>
      {children}
      <ContactFormDialog
        contact={contactDialog.record}
        onOpenChange={(open) =>
          setContactDialog((current) => ({ ...current, open }))
        }
        onSaved={(recordId, created) => {
          if (created) {
            void navigate({
              params: { recordId },
              to: "/contacts/$recordId",
            });
          }
        }}
        open={contactDialog.open}
        prefill={contactDialog.prefill}
      />
      <DealFormDialog
        deal={dealDialog.record}
        onOpenChange={(open) =>
          setDealDialog((current) => ({ ...current, open }))
        }
        open={dealDialog.open}
        prefill={dealDialog.prefill}
      />
      <ActivityFormDialog
        activity={activityDialog.record}
        onOpenChange={(open) =>
          setActivityDialog((current) => ({ ...current, open }))
        }
        open={activityDialog.open}
        prefill={activityDialog.prefill}
      />
    </CrmActionsContext.Provider>
  );
};

export const useCrmActions = (): CrmActions => {
  const context = useContext(CrmActionsContext);
  if (!context) {
    throw new Error("useCrmActions must be used within a CrmActionsProvider");
  }
  return context;
};
