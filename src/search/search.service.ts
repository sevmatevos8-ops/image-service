import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import * as fs from 'fs';
import { Image, ImageDocument } from '../images/schemas/image.schema';
import { OpenaiService } from '../openai/openai.service';
import { ElasticsearchService } from '../elasticsearch/elasticsearch.service';
import { SimilarImageDto } from './dto/similar-image.dto';
import { SyncEmbeddingsResponseDto } from './dto/sync-embeddings-response.dto';
import { getMimeType } from '../common/utils/helpers';

@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);
  private readonly imageDir: string;
  private readonly topK: number;
  private readonly minScore: number;

  constructor(
    @InjectModel(Image.name) private imageModel: Model<ImageDocument>,
    private readonly openaiService: OpenaiService,
    private readonly elasticsearchService: ElasticsearchService,
    private readonly configService: ConfigService,
  ) {
    this.imageDir =
      this.configService.get<string>('images.directory') || '../image_dir';
    this.topK = this.configService.get<number>('search.similarityTopK') || 50;
    this.minScore = this.configService.get<number>('search.minScore') || 0.5;
  }

  async syncEmbeddings(): Promise<SyncEmbeddingsResponseDto> {
    this.logger.log('Starting embedding synchronization to Elasticsearch');

    try {
      const images = await this.imageModel.find().exec();
      const total = images.length;

      if (total === 0) {
        return {
          message: 'No images found in MongoDB',
          synced: 0,
          failed: 0,
          total: 0,
        };
      }

      this.logger.log(`Found ${total} images in MongoDB`);

      const documents = images.map((img) => ({
        id: img._id.toString(),
        filename: img.filename,
        embedding: img.embedding,
      }));

      const result =
        await this.elasticsearchService.bulkIndexDocuments(documents);

      const message = `Synchronized ${result.success} of ${total} embeddings to Elasticsearch`;
      this.logger.log(message);

      return {
        message,
        synced: result.success,
        failed: result.failed,
        total,
      };
    } catch (error) {
      this.logger.error('Failed to sync embeddings', error);
      throw error;
    }
  }

  async searchSimilarByFile(
    file: Express.Multer.File,
  ): Promise<SimilarImageDto[]> {
    this.logger.log(
      `Searching similar images for uploaded file: ${file.originalname}`,
    );

    try {
      // Check if ES index is empty and sync if needed
      const docCount = await this.elasticsearchService.getDocumentCount();
      if (docCount === 0) {
        this.logger.log(
          'Elasticsearch index is empty, syncing embeddings first...',
        );
        await this.syncEmbeddings();
      }

      // Convert file to base64 data URL
      const base64 = file.buffer.toString('base64');
      const mimeType = file.mimetype || getMimeType(file.originalname);
      const dataUrl = `data:${mimeType};base64,${base64}`;

      // Generate description using Vision API
      this.logger.debug('Generating description with Vision API...');
      const description =
        await this.openaiService.generateImageDescription(dataUrl);
      this.logger.debug(`Description: ${description.substring(0, 100)}...`);

      // Generate embedding from description
      this.logger.debug('Generating embedding...');
      const embedding = await this.openaiService.generateEmbedding(description);

      // Perform kNN search
      this.logger.debug('Performing kNN search in Elasticsearch...');
      const results = await this.elasticsearchService.searchSimilar(
        embedding,
        this.topK,
        this.minScore,
      );

      this.logger.log(`Found ${results.length} similar images`);

      return results.map((result) => ({
        filename: result.filename,
        score: Math.round(result.score * 10000) / 10000, // Round to 4 decimals
      }));
    } catch (error) {
      this.logger.error('Failed to search similar images', error);
      throw error;
    }
  }

  async getElasticsearchStatus(): Promise<{
    connected: boolean;
    documentCount: number;
  }> {
    try {
      const connected = await this.elasticsearchService.ping();
      const documentCount = await this.elasticsearchService.getDocumentCount();

      return { connected, documentCount };
    } catch (error) {
      return { connected: false, documentCount: 0 };
    }
  }
}
