/**
 * Response DTO for image data
 */
export class ImageResponseDto {
  _id: string;
  filename: string;
  description: string;
  embedding: number[];
  createdAt: Date;
}
