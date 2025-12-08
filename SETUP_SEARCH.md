# 🚀 Quick Start Guide - Elasticsearch Integration

## Что было добавлено

### 1. **Новые модули**
- `ElasticsearchModule` - интеграция с Elasticsearch
- `SearchModule` - поиск похожих изображений

### 2. **Новые API endpoints**
- `POST /sync-embeddings` - синхронизация embedding из MongoDB в Elasticsearch
- `POST /search-similar` - поиск похожих изображений (multipart/form-data)
- `GET /elasticsearch/status` - статус подключения к Elasticsearch

### 3. **Обновленный UI**
- Форма загрузки изображения для поиска
- Кнопка "Sync Embeddings"
- Отображение похожих изображений с similarity score
- Score badge на карточках результатов

---

## Запуск

### Шаг 1: Запустить Elasticsearch и MongoDB
```bash
docker-compose up -d
```

Проверить статус:
```bash
docker-compose ps
```

### Шаг 2: Настроить .env файл (опционально)
```env
# Elasticsearch (по умолчанию)
ELASTICSEARCH_NODE=http://localhost:9200
ELASTICSEARCH_INDEX=image_embeddings

# Search settings
SIMILARITY_TOP_K=50
MIN_SIMILARITY_SCORE=0.5

# Существующие настройки...
OPENAI_API_KEY=your_key_here
IMAGE_DIR=../image_dir
MONGODB_URI=mongodb://localhost:27017/image-service
```

### Шаг 3: Запустить приложение
```bash
npm run start:dev
```

### Шаг 4: Использование

1. **Обработать изображения** (если еще не делали)
   - Открыть http://localhost:3000
   - Нажать "🚀 Process Images"
   - Дождаться завершения

2. **Синхронизировать embeddings в Elasticsearch**
   - Нажать "🔄 Sync Embeddings"
   - Дождаться сообщения о завершении

3. **Искать похожие изображения**
   - В секции "🔍 Search Similar Images"
   - Выбрать изображение
   - Нажать "🔎 Find Similar Images"
   - Просмотреть результаты с similarity scores

---

## Как это работает

### Процесс поиска:
1. Загружаете изображение
2. OpenAI Vision генерирует описание
3. Проверяется, есть ли уже embedding для похожего описания
4. Если нет - создается новый embedding через OpenAI
5. Elasticsearch выполняет kNN поиск по векторам (768 dimensions)
6. Возвращаются результаты с cosine similarity score

### Автоматическая синхронизация:
- При первом поиске, если индекс Elasticsearch пустой, автоматически выполняется sync
- Можно также синхронизировать вручную через кнопку

### Структура индекса Elasticsearch:
```json
{
  "id": "mongodb_id",
  "filename": "image.jpg",
  "embedding": [768 float values]
}
```

---

## Полезные команды

```bash
# Проверить статус Elasticsearch
curl http://localhost:9200/_cluster/health

# Посмотреть индекс
curl http://localhost:9200/image_embeddings/_count

# Синхронизировать embeddings через API
curl -X POST http://localhost:3000/sync-embeddings

# Поиск похожих через curl (пример)
curl -X POST http://localhost:3000/search-similar \
  -F "image=@/path/to/image.jpg"

# Остановить Docker контейнеры
docker-compose down

# Удалить данные (volumes)
docker-compose down -v
```

---

## Troubleshooting

**Elasticsearch не стартует:**
```bash
docker-compose logs elasticsearch
# Возможно нужно больше памяти
```

**Нет результатов поиска:**
- Проверьте, что embeddings синхронизированы
- Уменьшите MIN_SIMILARITY_SCORE в .env
- Проверьте, что изображения обработаны

**Ошибка при загрузке файла:**
- Проверьте формат (jpg, png, webp, gif)
- Размер файла (по умолчанию лимит Express)

---

## Архитектура

```
User uploads image
    ↓
Vision API → description
    ↓
Check if exists → use cached embedding
    ↓ (if not)
Embeddings API → new embedding
    ↓
Elasticsearch kNN search (cosine similarity)
    ↓
Return sorted results with scores
```

---

## Результат

✅ Elasticsearch интегрирован с kNN search
✅ Dense vector (768 dimensions) с cosine similarity
✅ Автоматическая синхронизация MongoDB → Elasticsearch
✅ UI с формой загрузки и отображением результатов
✅ Similarity scores на карточках изображений
✅ No duplicates в индексе (используется _id)

Готово к использованию! 🎉
