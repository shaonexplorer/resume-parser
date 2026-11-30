/**
 * PDF text extraction infrastructure.
 * For MVP: supports pdf_text format (already extracted text).
 * Optional: direct PDF file extraction via pdf-parse.
 */

import pdfParse from 'pdf-parse';
import { getLogger } from './logger.js';

export interface PDFExtractionResult {
  text: string;
  pages: number;
  info: Record<string, unknown> | null;
  success: boolean;
  error?: string;
}

/**
 * Extract text from PDF buffer.
 * Only extracts selectable text - no OCR.
 */
export async function extractPDFText(buffer: Buffer): Promise<PDFExtractionResult> {
  const logger = getLogger();

  try {
    // Validate buffer
    if (!buffer || buffer.length === 0) {
      return {
        text: '',
        pages: 0,
        info: null,
        success: false,
        error: 'Empty PDF buffer',
      };
    }

    // Check PDF magic bytes
    if (buffer.length < 4 || buffer[0] !== 0x25 || buffer[1] !== 0x50 || buffer[2] !== 0x44 || buffer[3] !== 0x46) {
      return {
        text: '',
        pages: 0,
        info: null,
        success: false,
        error: 'Invalid PDF file (missing PDF magic bytes)',
      };
    }

    logger.debug({ event: 'pdf_extraction_start', buffer_size: buffer.length }, 'Starting PDF extraction');

    const data = await pdfParse(buffer);

    logger.info({
      event: 'pdf_extraction_complete',
      pages: data.numpages,
      text_length: data.text.length,
    }, 'PDF extraction completed');

    return {
      text: data.text,
      pages: data.numpages,
      info: data.info || null,
      success: true,
    };
  } catch (error) {
    const err = error as Error;
    logger.error({
      event: 'pdf_extraction_failed',
      error: err.message,
    }, 'PDF extraction failed');

    return {
      text: '',
      pages: 0,
      info: null,
      success: false,
      error: `PDF extraction failed: ${err.message}`,
    };
  }
}

/**
 * Validate PDF file before extraction.
 */
export function validatePDFFile(buffer: Buffer, maxSizeBytes: number): { valid: boolean; error?: string } {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Empty file' };
  }

  if (buffer.length > maxSizeBytes) {
    return { valid: false, error: `File size ${buffer.length} bytes exceeds maximum ${maxSizeBytes} bytes` };
  }

  // Check magic bytes
  if (buffer.length < 4 || buffer[0] !== 0x25 || buffer[1] !== 0x50 || buffer[2] !== 0x44 || buffer[3] !== 0x46) {
    return { valid: false, error: 'Invalid PDF file format' };
  }

  return { valid: true };
}