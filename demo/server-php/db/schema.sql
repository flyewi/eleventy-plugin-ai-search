CREATE DATABASE IF NOT EXISTS ai_search_demo;
USE ai_search_demo;

-- 384 = output dimension of sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2.
-- If you swap in a different model, update this to match its dimension.
CREATE TABLE IF NOT EXISTS chunks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  url VARCHAR(512) NOT NULL,
  title VARCHAR(512) NOT NULL,
  chunk TEXT NOT NULL,
  embedding VECTOR(384) NOT NULL,
  -- DISTANCE must match what search.php queries with (VEC_DISTANCE_COSINE) —
  -- an index built for the wrong distance function is silently ignored
  -- (MariaDB falls back to a full table scan instead of using it).
  VECTOR INDEX (embedding) M=8 DISTANCE=cosine
);
