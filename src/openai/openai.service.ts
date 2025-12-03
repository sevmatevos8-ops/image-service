import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

@Injectable()
export class OpenaiService {
  private readonly logger = new Logger(OpenaiService.name);
  private readonly openai: OpenAI;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('openai.apiKey');

    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is not configured');
    }

    this.openai = new OpenAI({
      apiKey,
    });

    this.logger.log('OpenAI service initialized');
  }

  async generateImageDescription(imageDataUrl: string): Promise<string> {
    try {
      this.logger.debug('Generating image description...');

      const visionPrompt =
        this.configService.get<string>('openai.visionPrompt') ||
        'Describe this image in detail. Focus on the main subjects, objects, colors, composition, and overall atmosphere. Provide a comprehensive description in 2-4 sentences.';

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: visionPrompt,
              },
              {
                type: 'image_url',
                image_url: {
                  url: imageDataUrl,
                },
              },
            ],
          },
        ],
        max_tokens: 300,
      });

      const description = response.choices[0]?.message?.content;

      if (!description) {
        throw new Error('No description returned from OpenAI');
      }

      this.logger.debug(
        `Description generated: ${description.substring(0, 50)}...`,
      );

      return description.trim();
    } catch (error) {
      this.logger.error('Failed to generate image description', error);
      throw new Error(
        `OpenAI Vision API error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  async generateEmbedding(text: string): Promise<number[]> {
    try {
      this.logger.debug('Generating text embedding...');

      const response = await this.openai.embeddings.create({
        model: 'text-embedding-3-large',
        input: text,
        dimensions: 768,
      });

      const embedding = response.data[0]?.embedding;

      if (!embedding || embedding.length !== 768) {
        throw new Error(
          `Invalid embedding returned. Expected 768 dimensions, got ${embedding?.length || 0}`,
        );
      }

      this.logger.debug(`Embedding generated: ${embedding.length} dimensions`);

      return embedding;
    } catch (error) {
      this.logger.error('Failed to generate embedding', error);
      throw new Error(
        `OpenAI Embeddings API error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  async processImage(imageDataUrl: string): Promise<{
    description: string;
    embedding: number[];
  }> {
    this.logger.log('Processing image with OpenAI...');

    const description = await this.generateImageDescription(imageDataUrl);
    const embedding = await this.generateEmbedding(description);

    return {
      description,
      embedding,
    };
  }
}
