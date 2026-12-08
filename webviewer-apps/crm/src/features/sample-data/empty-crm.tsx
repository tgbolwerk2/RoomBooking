import {
  skipToken,
  useIsMutating,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import { SparklesIcon, UserPlusIcon, UsersIcon } from "lucide-react";
import { useEffect } from "react";
import { toast } from "sonner";

import { describeError } from "@/components/query-error";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { refreshRecords } from "@/data/collections";
import { queryClient } from "@/data/query-client";
import { useCrmActions } from "@/features/actions/crm-actions";
import { FRESH_COPY_KEY } from "@/lib/query-keys";

import { loadSampleData } from "./load-sample-data";

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** One sample load at a time, whichever screen's empty state started it. */
const SAMPLE_MUTATION_KEY = ["sample-data", "load"] as const;

/**
 * Load the file's sample data. In a fresh copy (a clone just opened, with no
 * records) it starts by itself, once: FileMaker clears the fresh-copy flag
 * when the load runs, so a file emptied later shows the button instead.
 */
const useSampleLoad = () => {
  const loading = useIsMutating({ mutationKey: SAMPLE_MUTATION_KEY }) > 0;
  const { data: freshCopy = false } = useQuery<boolean>({
    queryFn: skipToken,
    queryKey: FRESH_COPY_KEY,
  });
  const load = useMutation({
    mutationFn: loadSampleData,
    mutationKey: SAMPLE_MUTATION_KEY,
    onError: (error) => {
      toast.error("Couldn’t load the sample data", {
        description: describeError(error),
      });
    },
    onSettled: async () => {
      await refreshRecords();
    },
    onSuccess: (loaded) => {
      toast.success("Sample data loaded", {
        description: `${count(loaded.Contacts ?? 0, "contact", "contacts")}, ${count(loaded.Deal ?? 0, "deal", "deals")} and ${count(loaded.Activity ?? 0, "activity", "activities")}.`,
      });
    },
  });
  const { mutate } = load;

  useEffect(() => {
    if (!freshCopy || loading) {
      return;
    }
    // Cleared before the call, so no other render starts a second load.
    queryClient.setQueryData(FRESH_COPY_KEY, false);
    mutate();
  }, [freshCopy, loading, mutate]);

  return { handleLoad: () => mutate(), loading: loading || freshCopy };
};

/** Shown when the file has no contacts yet. */
export const EmptyCrm = () => {
  const actions = useCrmActions();
  const sample = useSampleLoad();

  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <UsersIcon />
        </EmptyMedia>
        <EmptyTitle>No contacts yet</EmptyTitle>
        <EmptyDescription>
          Add the first person you work with, or load a sample book of people at
          seven companies, with a live pipeline and twelve weeks of history, to
          explore the app.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {sample.loading ? (
          <p
            aria-live="polite"
            className="text-muted-foreground flex items-center gap-2 text-sm"
          >
            <Spinner aria-hidden="true" role="presentation" />
            Loading sample data…
          </p>
        ) : (
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => actions.newContact()}>
              <UserPlusIcon data-icon="inline-start" />
              Add contact
            </Button>
            <Button onClick={sample.handleLoad} variant="outline">
              <SparklesIcon data-icon="inline-start" />
              Load sample data
            </Button>
          </div>
        )}
      </EmptyContent>
    </Empty>
  );
};
