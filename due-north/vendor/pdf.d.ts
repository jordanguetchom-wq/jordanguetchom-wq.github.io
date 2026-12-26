// Just the parts of PDF.js this app calls.
export interface PdfText { str: string; transform: number[]; width: number; height: number }
export interface PdfPage { getTextContent(): Promise<{ items: (PdfText | { type: string })[] }> }
export interface PdfDocument { numPages: number; getPage(n: number): Promise<PdfPage> }
export const GlobalWorkerOptions: { workerSrc: string };
export function getDocument(options: object): { promise: Promise<PdfDocument>; destroy(): Promise<void> };
