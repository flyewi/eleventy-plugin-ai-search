CREATE DATABASE IF NOT EXISTS ai_search_demo;
USE ai_search_demo;

-- For EMBED_BACKEND=openai (see config.php / the root README). Separate
-- table from db/schema.sql's `chunks`, since OpenAI's text-embedding-3-small
-- (1536 dimensions) and the self-hosted sentence-transformers model (384)
-- produce incompatible, differently-sized vectors.
CREATE TABLE IF NOT EXISTS chunks_openai (
  id INT AUTO_INCREMENT PRIMARY KEY,
  url VARCHAR(512) NOT NULL,
  title VARCHAR(512) NOT NULL,
  chunk TEXT NOT NULL,
  embedding VECTOR(1536) NOT NULL,
  VECTOR INDEX (embedding) M=8 DISTANCE=cosine
);
