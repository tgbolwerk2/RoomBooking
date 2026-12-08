import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { contactsCollection } from "@/data/collections";
import { cn } from "@/lib/utils";

interface ContactKeyLinkProps {
  /** The contact's `PrimaryKey`, as a deal's or activity's `ID_Contact` holds it. */
  contactKey: string;
  children: ReactNode;
  className?: string;
}

/**
 * Deals and activities know their contact by key, but routes use the
 * FileMaker record id. Contacts are an eager collection, so the link finds
 * the record id in memory and goes straight there.
 */
export const ContactKeyLink = ({
  children,
  className,
  contactKey,
}: ContactKeyLinkProps) => {
  const navigate = useNavigate();
  return (
    <button
      className={cn(
        "max-w-full truncate text-left font-medium hover:underline disabled:opacity-60",
        className
      )}
      disabled={!contactKey}
      onClick={(event) => {
        event.stopPropagation();
        const contact = contactsCollection.get(contactKey);
        if (!contact?.recordId) {
          toast.error("That contact no longer exists");
          return;
        }
        void navigate({
          params: { recordId: contact.recordId },
          to: "/contacts/$recordId",
        });
      }}
      type="button"
    >
      {children}
    </button>
  );
};
