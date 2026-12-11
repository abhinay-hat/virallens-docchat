/** Error with an HTTP status and a message that is safe to show the user. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}
