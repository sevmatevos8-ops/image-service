export default () => ({
  port: parseInt(process.env.PORT || '3000', 10),
  mongodb: {
    uri: process.env.MONGODB_URI || 'mongodb://localhost:27017/image-service',
  },
  elasticsearch: {
    node: process.env.ELASTICSEARCH_NODE || 'http://localhost:9200',
    indexName: process.env.ELASTICSEARCH_INDEX || 'image_embeddings',
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
    visionPrompt:
      process.env.OPENAI_VISION_PROMPT ||
      'Describe this image in detail. Focus on the main subjects, objects, colors, composition, and overall atmosphere. Provide a comprehensive description in 2-4 sentences.',
  },
  images: {
    directory: process.env.IMAGE_DIR || '../image_dir',
    supportedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.gif'],
  },
  processing: {
    concurrentLimit: parseInt(process.env.CONCURRENT_LIMIT || '3', 10),
    delayBetweenBatches: parseInt(
      process.env.DELAY_BETWEEN_BATCHES || '1000',
      10,
    ),
    maxRetries: parseInt(process.env.MAX_RETRIES || '3', 10),
    retryDelay: parseInt(process.env.RETRY_DELAY || '1000', 10),
  },
  search: {
    similarityTopK: parseInt(process.env.SIMILARITY_TOP_K || '50', 10),
    minScore: parseFloat(process.env.MIN_SIMILARITY_SCORE || '0.5'),
  },
});
