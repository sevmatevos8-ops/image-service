import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from '@elastic/elasticsearch';

export interface ImageEmbeddingDocument {
  id: string;
  filename: string;
  embedding: number[];
}

export interface SimilarImageResult {
  id: string;
  filename: string;
  score: number;
}

@Injectable()
export class ElasticsearchService implements OnModuleInit {
  private readonly logger = new Logger(ElasticsearchService.name);
  private readonly client: Client;
  private readonly indexName: string;

  constructor(private readonly configService: ConfigService) {
    const node = this.configService.get<string>('elasticsearch.node');
    this.indexName =
      this.configService.get<string>('elasticsearch.indexName') ||
      'image_embeddings';

    this.client = new Client({
      node,
    });

    this.logger.log(`Elasticsearch client initialized: ${node}`);
  }

  async onModuleInit() {
    try {
      await this.ensureIndexExists();
      this.logger.log('Elasticsearch index is ready');
    } catch (error) {
      this.logger.error('Failed to initialize Elasticsearch index', error);
    }
  }

  private async ensureIndexExists(): Promise<void> {
    try {
      const exists = await this.client.indices.exists({
        index: this.indexName,
      });

      if (!exists) {
        this.logger.log(`Creating index: ${this.indexName}`);
        await this.createIndex();
      } else {
        this.logger.log(`Index already exists: ${this.indexName}`);
      }
    } catch (error) {
      this.logger.error('Error checking/creating index', error);
      throw error;
    }
  }

  private async createIndex(): Promise<void> {
    await this.client.indices.create({
      index: this.indexName,
      mappings: {
        properties: {
          id: {
            type: 'keyword',
          },
          filename: {
            type: 'keyword',
          },
          embedding: {
            type: 'dense_vector',
            dims: 768,
            index: true,
            similarity: 'cosine',
          },
        },
      },
    });

    this.logger.log(`Index created: ${this.indexName}`);
  }

  async indexDocument(document: ImageEmbeddingDocument): Promise<void> {
    try {
      await this.client.index({
        index: this.indexName,
        id: document.id,
        document: {
          id: document.id,
          filename: document.filename,
          embedding: document.embedding,
        },
        refresh: true,
      });

      this.logger.debug(`Indexed document: ${document.filename}`);
    } catch (error) {
      this.logger.error(
        `Failed to index document: ${document.filename}`,
        error,
      );
      throw error;
    }
  }

  async bulkIndexDocuments(
    documents: ImageEmbeddingDocument[],
  ): Promise<{ success: number; failed: number }> {
    if (documents.length === 0) {
      return { success: 0, failed: 0 };
    }

    try {
      const operations = documents.flatMap((doc) => [
        { index: { _index: this.indexName, _id: doc.id } },
        {
          id: doc.id,
          filename: doc.filename,
          embedding: doc.embedding,
        },
      ]);

      const result = await this.client.bulk({
        operations,
        refresh: true,
      });

      const failed = result.items.filter((item) => item.index?.error).length;
      const success = documents.length - failed;

      this.logger.log(
        `Bulk index completed: ${success} success, ${failed} failed`,
      );

      return { success, failed };
    } catch (error) {
      this.logger.error('Bulk indexing failed', error);
      throw error;
    }
  }

  async searchSimilar(
    embedding: number[],
    topK: number = 50,
    minScore: number = 0.5,
  ): Promise<SimilarImageResult[]> {
    try {
      const response = await this.client.search({
        index: this.indexName,
        size: topK,
        query: {
          script_score: {
            query: { match_all: {} },
            script: {
              source:
                "cosineSimilarity(params.query_vector, 'embedding') + 1.0",
              params: {
                query_vector: embedding,
              },
            },
          },
        },
      });

      const results: SimilarImageResult[] = response.hits.hits
        .map((hit: any) => ({
          id: hit._source.id as string,
          filename: hit._source.filename as string,
          score: hit._score - 1.0, // Normalize back (we added 1.0 in script)
        }))
        .filter((result) => result.score >= minScore);

      this.logger.log(`Found ${results.length} similar images`);

      return results;
    } catch (error) {
      this.logger.error('Search failed', error);
      throw error;
    }
  }

  async getDocumentCount(): Promise<number> {
    try {
      const result = await this.client.count({
        index: this.indexName,
      });

      return result.count;
    } catch (error) {
      this.logger.error('Failed to get document count', error);
      return 0;
    }
  }

  async deleteIndex(): Promise<void> {
    try {
      await this.client.indices.delete({
        index: this.indexName,
      });
      this.logger.log(`Index deleted: ${this.indexName}`);
    } catch (error) {
      this.logger.error('Failed to delete index', error);
      throw error;
    }
  }

  async ping(): Promise<boolean> {
    try {
      await this.client.ping();
      return true;
    } catch (error) {
      this.logger.error('Elasticsearch ping failed', error);
      return false;
    }
  }
}
