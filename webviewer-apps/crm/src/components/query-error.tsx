import { FileMakerError } from "@adk/fmdapi";
import { RotateCwIcon, TriangleAlertIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FileMakerScriptError } from "@/lib/fm-script";
import { RecordError } from "@/lib/record-error";
import type { RecordProblem } from "@/lib/record-error";

const FILEMAKER_UNAVAILABLE = /window\.FileMaker|no FileMaker file/u;

const RECORD_IN_USE = 301;
const NOT_UNIQUE = 504;
const FIRST_VALIDATION = 500;
const LAST_VALIDATION = 511;
const ACCESS_DENIED = new Set([200, 201]);
const RECORD_MISSING = 5002;
const QUERY_FAILED = 8310;
const LAYOUT_MISSING = 105;

const RECORD_PROBLEMS: Record<RecordProblem, string> = {
  "not-returned": "FileMaker did not return the record it saved.",
  "record-gone": "FileMaker no longer has this record.",
  "still-creating":
    "This record is still being created in FileMaker; try again in a moment.",
};

/** FileMaker's error number, from a script's error or the Data API's. */
const fileMakerCode = (error: unknown): number | undefined => {
  if (error instanceof FileMakerScriptError) {
    return error.code;
  }
  if (error instanceof FileMakerError) {
    const code = Number(error.code);
    return Number.isFinite(code) ? code : undefined;
  }
  return undefined;
};

const describeCode = (code: number): string => {
  if (code === RECORD_IN_USE) {
    return "Someone is editing this record in FileMaker; try again once they have finished.";
  }
  if (code === NOT_UNIQUE) {
    return "That value must be unique, and another record already has it.";
  }
  if (code >= FIRST_VALIDATION && code <= LAST_VALIDATION) {
    return "FileMaker’s validation refused a value.";
  }
  if (ACCESS_DENIED.has(code)) {
    return "This account isn’t allowed to make that change.";
  }
  if (code === RECORD_MISSING) {
    return "FileMaker no longer has this record.";
  }
  if (code === QUERY_FAILED) {
    return "FileMaker couldn’t run a query the app needs.";
  }
  if (code === LAYOUT_MISSING) {
    return "The CRM file is missing a layout the app needs.";
  }
  return `FileMaker error ${code}.`;
};

/**
 * A plain-language explanation of why FileMaker did not answer. It reads the
 * error's kind and FileMaker's error number, never its message, which is
 * written for developers.
 */
export const describeError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);
  if (FILEMAKER_UNAVAILABLE.test(message)) {
    return "The app could not reach FileMaker. Open the CRM file in FileMaker Pro and try again.";
  }
  if (error instanceof RecordError) {
    return RECORD_PROBLEMS[error.problem];
  }
  const code = fileMakerCode(error);
  if (code !== undefined) {
    return describeCode(code);
  }
  if (error instanceof Error && error.cause !== undefined) {
    return describeError(error.cause);
  }
  return "Something went wrong.";
};

export const QueryError = ({
  error,
  onRetry,
  title = "Couldn’t load this data",
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) => (
  <Alert variant="destructive">
    <TriangleAlertIcon />
    <AlertTitle>{title}</AlertTitle>
    <AlertDescription>
      <p>{describeError(error)}</p>
      {onRetry ? (
        <Button className="mt-2" onClick={onRetry} size="sm" variant="outline">
          <RotateCwIcon data-icon="inline-start" />
          Try again
        </Button>
      ) : null}
    </AlertDescription>
  </Alert>
);
