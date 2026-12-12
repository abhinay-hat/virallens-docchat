/** Error with an HTTP status and a message that is safe to show the user. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

/** The free-model daily request cap on the key is used up. */
export class DailyLimitError extends Error {
  constructor() { super("The free AI quota for today is used up. It resets at 00:00 UTC (05:30 IST)."); }
}
