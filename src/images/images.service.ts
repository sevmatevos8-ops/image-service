import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import * as fs from 'fs';
import * as path from 'path';
import { Image, ImageDocument } from './schemas/image.schema';
import { OpenaiService } from '../openai/openai.service';
import { ProcessingStatusDto } from './dto/processing-status.dto';
import {
  sleep,
  withRetry,
  getMimeType,
  formatDuration,
} from '../common/utils/helpers';

interface ProcessingState {
  status: 'idle' | 'processing' | 'completed' | 'error';
  total: number;
  processed: number;
  failed: number;
  currentFile: string | null;
  errors: Array<{ filename: string; error: string }>;
  startTime: number | null;
}

@Injectable()
export class ImagesService {
  private readonly logger = new Logger(ImagesService.name);
  private processingState: ProcessingState = {
    status: 'idle',
    total: 0,
    processed: 0,
    failed: 0,
    currentFile: null,
    errors: [],
    startTime: null,
  };

  private readonly imageDir: string;
  private readonly supportedExtensions: string[];
  private readonly concurrentLimit: number;
  private readonly delayBetweenBatches: number;
  private readonly maxRetries: number;
  private readonly retryDelay: number;

  constructor(
    @InjectModel(Image.name) private imageModel: Model<ImageDocument>,
    private readonly openaiService: OpenaiService,
    private readonly configService: ConfigService,
  ) {
    this.imageDir = path.resolve(
      this.configService.get<string>('images.directory') || '../image_dir',
    );
    this.supportedExtensions =
      this.configService.get<string[]>('images.supportedExtensions') || [];
    this.concurrentLimit =
      this.configService.get<number>('processing.concurrentLimit') || 3;
    this.delayBetweenBatches =
      this.configService.get<number>('processing.delayBetweenBatches') || 1000;
    this.maxRetries =
      this.configService.get<number>('processing.maxRetries') || 3;
    this.retryDelay =
      this.configService.get<number>('processing.retryDelay') || 1000;

    this.logger.log(`Image directory: ${this.imageDir}`);
    this.logger.log(
      `Supported extensions: ${this.supportedExtensions.join(', ')}`,
    );
    this.logger.log(
      `Processing config: concurrent=${this.concurrentLimit}, delay=${this.delayBetweenBatches}ms`,
    );
  }

  async findAll(): Promise<ImageDocument[]> {
    return this.imageModel.find().sort({ createdAt: -1 }).exec();
  }

  getProcessingStatus(): ProcessingStatusDto {
    const { status, total, processed, failed, currentFile, errors, startTime } =
      this.processingState;

    const percentage = total > 0 ? (processed / total) * 100 : 0;

    let estimatedTimeRemaining: string | undefined;
    if (status === 'processing' && startTime && processed > 0) {
      const elapsed = (Date.now() - startTime) / 1000; // seconds
      const avgTimePerImage = elapsed / processed;
      const remaining = (total - processed) * avgTimePerImage;
      estimatedTimeRemaining = formatDuration(remaining);
    }

    return {
      status,
      total,
      processed,
      failed,
      percentage: Math.round(percentage * 100) / 100,
      currentFile: currentFile || undefined,
      estimatedTimeRemaining,
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  startProcessing(): { message: string; status: string } {
    if (this.processingState.status === 'processing') {
      return {
        message: 'Processing is already running',
        status: 'already_running',
      };
    }

    this.processingState = {
      status: 'processing',
      total: 0,
      processed: 0,
      failed: 0,
      currentFile: null,
      errors: [],
      startTime: Date.now(),
    };

    this.processImagesInBackground().catch((error) => {
      this.logger.error('Background processing failed', error);
      this.processingState.status = 'error';
    });

    return {
      message: 'Image processing started',
      status: 'started',
    };
  }

  private async processImagesInBackground(): Promise<void> {
    try {
      this.logger.log('Starting background image processing...');

      const allFiles = await this.scanImageDirectory();
      this.logger.log(`Found ${allFiles.length} image files`);

      const processedFilenames = await this.getProcessedFilenames();
      this.logger.log(`Already processed: ${processedFilenames.size} files`);

      const filesToProcess = allFiles.filter(
        (file) => !processedFilenames.has(file),
      );

      this.processingState.total = filesToProcess.length;
      this.logger.log(`Files to process: ${filesToProcess.length}`);

      if (filesToProcess.length === 0) {
        this.logger.log('No new files to process');
        this.processingState.status = 'completed';
        return;
      }

      await this.processBatches(filesToProcess);

      this.processingState.status = 'completed';
      this.logger.log(
        `Processing completed: ${this.processingState.processed} processed, ${this.processingState.failed} failed`,
      );
    } catch (error) {
      this.logger.error('Error in background processing', error);
      this.processingState.status = 'error';
      throw error;
    }
  }

  private async scanImageDirectory(): Promise<string[]> {
    try {
      const files = await fs.promises.readdir(this.imageDir);

      return files.filter((file) => {
        const ext = path.extname(file).toLowerCase();
        return this.supportedExtensions.includes(ext);
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.logger.error(`Image directory not found: ${this.imageDir}`);
        throw new Error(`Image directory does not exist: ${this.imageDir}`);
      }
      throw error;
    }
  }

  private async getProcessedFilenames(): Promise<Set<string>> {
    const processed = await this.imageModel
      .find()
      .select('filename')
      .lean()
      .exec();
    return new Set(processed.map((img) => img.filename));
  }

  private async processBatches(files: string[]): Promise<void> {
    for (let i = 0; i < files.length; i += this.concurrentLimit) {
      const batch = files.slice(i, i + this.concurrentLimit);

      this.logger.log(
        `Processing batch ${Math.floor(i / this.concurrentLimit) + 1}: ${batch.length} files`,
      );

      await Promise.allSettled(
        batch.map((filename) => this.processSingleImage(filename)),
      );

      if (i + this.concurrentLimit < files.length) {
        await sleep(this.delayBetweenBatches);
      }
    }
  }

  private async processSingleImage(filename: string): Promise<void> {
    this.processingState.currentFile = filename;

    try {
      this.logger.log(`Processing: ${filename}`);

      const filePath = path.join(this.imageDir, filename);
      const fileBuffer = await fs.promises.readFile(filePath);

      const base64Image = fileBuffer.toString('base64');
      const mimeType = getMimeType(filename);
      const dataUrl = `data:${mimeType};base64,${base64Image}`;

      const result = await withRetry(
        () => this.openaiService.processImage(dataUrl),
        this.maxRetries,
        this.retryDelay,
      );

      await this.imageModel.create({
        filename,
        description: result.description,
        embedding: result.embedding,
        createdAt: new Date(),
      });

      this.processingState.processed++;
      this.logger.log(
        `✓ Processed ${filename} (${this.processingState.processed}/${this.processingState.total})`,
      );
    } catch (error) {
      this.processingState.failed++;
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';

      this.processingState.errors.push({
        filename,
        error: errorMessage,
      });

      this.logger.error(`✗ Failed to process ${filename}: ${errorMessage}`);
    } finally {
      this.processingState.currentFile = null;
    }
  }

  getImagePath(filename: string): string {
    return path.join(this.imageDir, filename);
  }

  async imageExists(filename: string): Promise<boolean> {
    try {
      const filePath = this.getImagePath(filename);
      await fs.promises.access(filePath, fs.constants.R_OK);
      return true;
    } catch {
      return false;
    }
  }
}
