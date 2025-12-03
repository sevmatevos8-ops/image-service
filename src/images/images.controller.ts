import {
  Controller,
  Get,
  Post,
  Param,
  Res,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { ImagesService } from './images.service';
import { ImageResponseDto } from './dto/image-response.dto';
import { ProcessingStatusDto } from './dto/processing-status.dto';
import { ProcessImagesResponseDto } from './dto/process-images-response.dto';

@Controller()
export class ImagesController {
  private readonly logger = new Logger(ImagesController.name);

  constructor(private readonly imagesService: ImagesService) {}

  @Post('process-images')
  processImages(): ProcessImagesResponseDto {
    this.logger.log('POST /process-images - Starting image processing');
    const result = this.imagesService.startProcessing();
    return {
      message: result.message,
      status: result.status as 'started' | 'already_running',
    };
  }

  @Get('process-images/status')
  getProcessingStatus(): ProcessingStatusDto {
    return this.imagesService.getProcessingStatus();
  }

  @Get('api/images')
  async getAllImages(): Promise<ImageResponseDto[]> {
    this.logger.log('GET /api/images - Fetching all images');
    const images = await this.imagesService.findAll();
    return images.map((img) => ({
      _id: img._id.toString(),
      filename: img.filename,
      description: img.description,
      embedding: img.embedding,
      createdAt: img.createdAt,
    }));
  }

  @Get('files/:filename')
  async getImageFile(
    @Param('filename') filename: string,
    @Res() res: Response,
  ): Promise<void> {
    this.logger.log(`GET /files/${filename} - Serving image file`);

    const exists = await this.imagesService.imageExists(filename);

    if (!exists) {
      throw new NotFoundException(`Image file not found: ${filename}`);
    }

    const filePath = this.imagesService.getImagePath(filename);
    res.sendFile(filePath);
  }
}
