import type { TActivity } from "@/config/schemas/filemaker/Activity";
import { contactName } from "@/features/contacts/contact-name";
import {
  fileMakerDateToIso,
  isoToFileMakerDate,
  toIsoDate,
} from "@/lib/filemaker";

import type { ActivityInput } from "./api";
import { defaultSubject, isDone } from "./rules";

export interface ActivityFormValues {
  /** True to log something that happened, false to plan it. */
  done: boolean;
  type: string;
  contactKey: string;
  contactLabel: string;
  /** A deal's `ID`, or "" for none. */
  dealKey: string;
  subject: string;
  /** `YYYY-MM-DD`. */
  date: string;
  notes: string;
}

export type ActivityFormErrors = Partial<
  Record<keyof ActivityFormValues, string>
>;

export const toFormValues = (
  activity?: TActivity,
  prefill: Partial<ActivityFormValues> = {},
  now = new Date()
): ActivityFormValues => {
  if (activity) {
    return {
      contactKey: activity.ID_Contact,
      contactLabel: contactName({
        Company: activity["Contacts::Company"],
        "First Name": activity["Contacts::First Name"],
        "Last Name": activity["Contacts::Last Name"],
      }),
      date: fileMakerDateToIso(activity.Date_Activity),
      dealKey: activity.ID_Deal,
      done: isDone(activity),
      notes: activity.Notes,
      subject: activity.Subject,
      type: activity.Type,
      ...prefill,
    };
  }
  const done = prefill.done ?? prefill.type !== "Task";
  return {
    contactKey: "",
    contactLabel: "",
    date: toIsoDate(now),
    dealKey: "",
    done,
    notes: "",
    subject: "",
    type: done ? "Call" : "Task",
    ...prefill,
  };
};

export const validateActivityForm = (
  values: ActivityFormValues,
  now = new Date()
): ActivityFormErrors => {
  const errors: ActivityFormErrors = {};
  if (!values.contactKey) {
    errors.contactKey = "Choose who this is with.";
  }
  if (!values.type) {
    errors.type = "Choose what kind of activity this is.";
  }
  if (
    !values.subject.trim() &&
    defaultSubject(values.type, values.contactLabel || "them") === undefined
  ) {
    errors.subject = "Say what needs doing.";
  }
  if (values.done && !values.date) {
    errors.date = "Enter when it happened.";
  } else if (values.done && values.date > toIsoDate(now)) {
    errors.date = "That date hasn’t happened yet. Plan it instead?";
  }
  return errors;
};

export const toActivityInput = (values: ActivityFormValues): ActivityInput => ({
  Date_Activity: isoToFileMakerDate(values.date),
  ID_Contact: values.contactKey,
  ID_Deal: values.dealKey,
  Notes: values.notes.trim(),
  Subject:
    values.subject.trim() ||
    (defaultSubject(values.type, values.contactLabel) ?? ""),
  Type: values.type,
  done: values.done,
});
