import { forgetActivities } from "./activity-sync";
import { activitiesCollection, EAGER_COLLECTIONS } from "./collections";
import { queryClient } from "./query-client";

/**
 * Put the data layer back as the app starts it. The collections and the
 * QueryClient are module singletons, so the tests call this between cases;
 * a cleaned-up collection starts syncing again the next time it is used.
 */
export const resetDataLayer = async () => {
  await Promise.all(
    [...EAGER_COLLECTIONS, activitiesCollection].map((collection) =>
      collection.cleanup()
    )
  );
  forgetActivities();
  queryClient.clear();
};
