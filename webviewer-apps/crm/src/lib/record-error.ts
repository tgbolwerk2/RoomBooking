/** Why a saved record could not be used: the screen explains each one. */
export type RecordProblem = "still-creating" | "record-gone" | "not-returned";

/**
 * FileMaker answered, but not with the record the app needed. The message is
 * for developers; `describeError` explains the `problem`.
 */
export class RecordError extends Error {
  readonly problem: RecordProblem;

  constructor(problem: RecordProblem, message: string) {
    super(message);
    this.name = "RecordError";
    this.problem = problem;
  }
}
