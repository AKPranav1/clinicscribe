/** An expected failure whose message is safe and useful to show the doctor. */
export class DomainError extends Error {
  constructor(
    message: string,
    public status = 400,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/**
 * A speech or AI provider failed. The message is written for the doctor and
 * never includes upstream response bodies, which may echo keys or prompts.
 */
export class ProviderError extends DomainError {
  constructor(message: string, status = 502) {
    super(message, status);
  }
}
