// Public entry of the calculator app. Code outside src/domains/calculator imports from here only (see boundary.test.ts).
export { CalcError } from "./services/CalcError";
export { CalculatorMachine } from "./services/CalculatorMachine";
export { FinancialCalculator, type CalculatorMode } from "./components/FinancialCalculator";
export type { CalcState, CalcView, TapeLine } from "./types";
export { CalculatorDock } from "./components/CalculatorDock";
export { CalculatorButton } from "./components/CalculatorButton";
export { usePopOut } from "./components/usePopOut";
