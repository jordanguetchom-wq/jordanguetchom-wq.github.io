// Just the parts of PDF.js this app calls.
export interface PdfText { str: string; transform: number[]; width: number; height: number }
export interface PdfPage {
  /** 0, 90, 180 or 270 */
  rotate: number;
  getTextContent(): Promise<{ items: (PdfText | { type: string })[] }>;
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
  cleanup(): void;
}
export interface PdfDocument { numPages: number; getPage(n: number): Promise<PdfPage> }
export const OPS: Record<string, number>;
export const GlobalWorkerOptions: { workerSrc: string };
export function getDocument(options: object): { promise: Promise<PdfDocument>; destroy(): Promise<void> };
