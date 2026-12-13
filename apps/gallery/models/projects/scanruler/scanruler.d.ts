export type ModelRequest =
  | { type: 'render'; parameters: Readonly<Record<string, unknown>>; verify?: boolean }
  | { type: 'export'; format: string; optimized: boolean };
export type ModelOutput = { bytes: Uint8Array<ArrayBuffer>; details?: string[]; plate?: {name:string;summary:string} };
export type ModelProcessor = (request: ModelRequest) => Promise<ModelOutput>;
export function openModel(files: Readonly<Record<string,string|Uint8Array<ArrayBuffer>>>, wasmUrl?: string): Promise<ModelProcessor>;
