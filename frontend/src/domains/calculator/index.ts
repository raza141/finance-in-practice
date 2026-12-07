// Public entry of the calculator app. Code outside src/domains/calculator imports from here only (see boundary.test.ts).
export { CalcError } from "./services/CalcError";
export { CalculatorMachine } from "./services/CalculatorMachine";
export type { CalcState, CalcView, TapeLine } from "./types";
