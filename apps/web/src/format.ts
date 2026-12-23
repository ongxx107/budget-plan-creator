const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });
const dayAndTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

/** `Dec 23, 2026`, in the reader's time zone. */
export function formatDate(iso: string): string {
  return day.format(new Date(iso));
}

/** `Dec 23, 2026, 7:33 PM`, in the reader's time zone. */
export function formatDateTime(iso: string): string {
  return dayAndTime.format(new Date(iso));
}

/**
 * A plan input as text that is the same for the same values, whatever order its keys come in.
 * The database returns stored inputs with their keys reordered.
 */
export function inputKey(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) =>
    nested !== null && typeof nested === 'object' && !Array.isArray(nested)
      ? Object.fromEntries(
          Object.entries(nested as Record<string, unknown>).toSorted(([a], [b]) =>
            a.localeCompare(b),
          ),
        )
      : nested,
  );
}
