import {
  Controller,
  Post,
  Get,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SearchService } from './search.service';
import { SimilarImageDto } from './dto/similar-image.dto';
import { SyncEmbeddingsResponseDto } from './dto/sync-embeddings-response.dto';

@Controller()
export class SearchController {
  private readonly logger = new Logger(SearchController.name);

  constructor(private readonly searchService: SearchService) {}

  @Post('sync-embeddings')
  async syncEmbeddings(): Promise<SyncEmbeddingsResponseDto> {
    this.logger.log('POST /sync-embeddings - Starting embedding sync');
    return this.searchService.syncEmbeddings();
  }

  @Post('search-similar')
  @UseInterceptors(FileInterceptor('image'))
  async searchSimilar(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<SimilarImageDto[]> {
    this.logger.log('POST /search-similar - Searching for similar images');

    if (!file) {
      throw new BadRequestException('No image file provided');
    }

    const allowedMimeTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/gif',
    ];

    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        `Invalid file type. Allowed types: ${allowedMimeTypes.join(', ')}`,
      );
    }

    return this.searchService.searchSimilarByFile(file);
  }

  @Get('elasticsearch/status')
  async getElasticsearchStatus() {
    return this.searchService.getElasticsearchStatus();
  }
}
