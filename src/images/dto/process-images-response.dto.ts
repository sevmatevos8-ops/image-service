/**
 * Response DTO for process-images endpoint
 */
export class ProcessImagesResponseDto {
  message: string;
  status: 'started' | 'already_running';
}
