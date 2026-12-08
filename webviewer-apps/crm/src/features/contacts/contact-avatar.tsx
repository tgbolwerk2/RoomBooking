import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { TContacts } from "@/config/schemas/filemaker/Contacts";
import { cn } from "@/lib/utils";

import { contactInitials } from "./contact-name";

/**
 * Six soft tints, picked by the contact's key, so a person keeps the same
 * colour everywhere. Decorative only: the initials carry the identity.
 */
const TINTS = [
  "bg-tint-blue text-tint-blue-foreground",
  "bg-tint-amber text-tint-amber-foreground",
  "bg-tint-green text-tint-green-foreground",
  "bg-tint-rose text-tint-rose-foreground",
  "bg-tint-violet text-tint-violet-foreground",
  "bg-tint-cyan text-tint-cyan-foreground",
] as const;

const HASH_MULTIPLIER = 31;

/** A stable index into `TINTS` for any string. */
export const tintIndex = (key: string): number => {
  let hash = 0;
  for (const char of key) {
    hash =
      (hash * HASH_MULTIPLIER + (char.codePointAt(0) ?? 0)) % 2_147_483_647;
  }
  return hash % TINTS.length;
};

interface ContactAvatarProps {
  contact: Partial<
    Pick<TContacts, "Company" | "First Name" | "Last Name" | "PrimaryKey">
  >;
  size?: "default" | "lg" | "sm";
  className?: string;
}

export const ContactAvatar = ({
  className,
  contact,
  size = "default",
}: ContactAvatarProps) => (
  <Avatar aria-hidden className={className} size={size}>
    <AvatarFallback
      className={cn(
        "font-medium",
        size === "lg" && "text-base",
        TINTS[tintIndex(contact.PrimaryKey ?? contactInitials(contact))]
      )}
    >
      {contactInitials(contact)}
    </AvatarFallback>
  </Avatar>
);
