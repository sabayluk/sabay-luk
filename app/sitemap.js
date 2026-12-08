import { supabase } from '../supabase';

export const revalidate = 3600;

const BASE_URL = 'https://www.sabayluk.com';

export default async function sitemap() {
  const now = new Date();

  const staticRoutes = [
    {
      url: `${BASE_URL}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${BASE_URL}/plans`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${BASE_URL}/shop`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${BASE_URL}/faq`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/register`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${BASE_URL}/privacy`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.4,
    },
    {
      url: `${BASE_URL}/terms`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.4,
    },
  ];

  try {
    const { data: stores, error } = await supabase
      .from('stores')
      .select('slug, updated_at')
      .eq('status', 'ACTIVE')
      .limit(500);

    if (error || !Array.isArray(stores)) {
      return staticRoutes;
    }

    const storeRoutes = stores
      .filter((store) => store && store.slug)
      .map((store) => ({
        url: `${BASE_URL}/store/${encodeURIComponent(store.slug)}`,
        lastModified: store.updated_at ? new Date(store.updated_at) : now,
        changeFrequency: 'daily',
        priority: 0.8,
      }));

    return [...staticRoutes, ...storeRoutes];
  } catch {
    return staticRoutes;
  }
}
