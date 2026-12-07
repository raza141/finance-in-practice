/** BA II Plus error codes. Thrown by the math engines, shown by the calculator as "Error n" plus a plain reason. */
export type ErrorCode = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export class CalcError extends Error {
  static readonly MESSAGES: Record<ErrorCode, string> = {
    1: "Result too large or divided by 0, check the inputs",
    2: "Invalid input for this key, check the sign or value",
    3: "Too many pending operations, press = first",
    4: "Value out of range, check P/Y, N or AMORT P1 and P2",
    5: "No solution, enter outflows as negative so signs change",
    6: "Invalid date, enter MM.DDYY between 1950 and 2049",
    7: "No answer found, check the cash flows and their signs",
    8: "Calculation cancelled, press CPT to run it again",
  };

  constructor(readonly code: ErrorCode) {
    super(`Error ${code}`);
  }

  get reason(): string {
    return CalcError.MESSAGES[this.code];
  }
}
