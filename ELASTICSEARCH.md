# Elasticsearch Integration - Quick Start

## Starting Elasticsearch with Docker Compose

```bash
# Start Elasticsearch and MongoDB
docker-compose up -d

# Check status
docker-compose ps

# View logs
docker-compose logs -f elasticsearch

# Stop services
docker-compose down
```

## Elasticsearch will be available at:
- http://localhost:9200

## Environment Variables

Add to your `.env` file:

```env
# Elasticsearch
ELASTICSEARCH_NODE=http://localhost:9200
ELASTICSEARCH_INDEX=image_embeddings

# Search Configuration
SIMILARITY_TOP_K=50
MIN_SIMILARITY_SCORE=0.5
```

## API Endpoints

### Sync Embeddings to Elasticsearch
```bash
POST /sync-embeddings
```

### Search Similar Images
```bash
POST /search-similar
Content-Type: multipart/form-data

Body: { image: <file> }
```

### Check Elasticsearch Status
```bash
GET /elasticsearch/status
```

## Workflow

1. **Process Images** (if not done yet)
   - Click "🚀 Process Images" button
   - Wait for processing to complete

2. **Sync to Elasticsearch**
   - Click "🔄 Sync Embeddings" button
   - This will transfer all embeddings from MongoDB to Elasticsearch

3. **Search Similar Images**
   - Choose an image file
   - Click "🔎 Find Similar Images"
   - View results sorted by similarity score

## Notes

- First search will auto-sync if ES index is empty
- Similarity scores range from 0 to 1 (higher = more similar)
- Results are filtered by MIN_SIMILARITY_SCORE (default: 0.5)
