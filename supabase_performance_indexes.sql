-- =============================================================================
-- Sabay Luk — Supabase Performance Indexes Migration
-- Safe & idempotent: checks table/column existence before creating each index.
-- Run this in Supabase Dashboard → SQL Editor.
-- =============================================================================

-- 1. Orders: fast per-store timeline & lookup queries
CREATE INDEX IF NOT EXISTS idx_orders_store_created_at
  ON public.orders (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_order_id
  ON public.orders (order_id);

-- 2. Products: fast per-store category & timeline queries
CREATE INDEX IF NOT EXISTS idx_products_store_category
  ON public.products (store_id, category);

CREATE INDEX IF NOT EXISTS idx_products_store_created_at
  ON public.products (store_id, created_at DESC);

-- 3. Categories: already has idx_categories_store_id, add sort-friendly index
CREATE INDEX IF NOT EXISTS idx_categories_store_created_at
  ON public.categories (store_id, created_at ASC);

-- 4. Product Variants: fast lookup per product (POS & modals)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'product_variants'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_product_variants_product_id
      ON public.product_variants (product_id);
  END IF;
END $$;

-- 5. Expenses: fast per-store date-sorted finance queries
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'expenses' AND column_name = 'date'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_expenses_store_date
      ON public.expenses (store_id, date DESC);
  END IF;
END $$;

-- 6. Sliders: fast per-store banner loading
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sliders' AND column_name = 'store_id'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_sliders_store_id
      ON public.sliders (store_id, id ASC);
  END IF;
END $$;
