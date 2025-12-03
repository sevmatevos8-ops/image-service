/**
 * Response DTO for processing status
 */
export class ProcessingStatusDto {
  status: 'idle' | 'processing' | 'completed' | 'error';
  total: number;
  processed: number;
  failed: number;
  percentage: number;
  currentFile?: string;
  estimatedTimeRemaining?: string;
  errors?: Array<{ filename: string; error: string }>;
}
