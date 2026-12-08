/** The total of `value` over `items`. */
export const sumBy = <T>(items: readonly T[], value: (item: T) => number) => {
  let total = 0;
  for (const item of items) {
    total += value(item);
  }
  return total;
};
