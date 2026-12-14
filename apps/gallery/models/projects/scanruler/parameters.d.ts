export const defaultParameters: Readonly<Record<string, unknown>>;
export function controls(parameters: Readonly<Record<string, unknown>>): ReadonlyArray<{
  key: string;
  label: string;
  options?: ReadonlyArray<{ value: string | number | boolean; label: string }>;
  isDisabled?: boolean;
  min?: number;
  max?: number;
}>;
