import type { Tables } from '@/types/database';

export type ProductRow = Tables<'products'>;
export type CategoryRow = Pick<Tables<'categories'>, 'id' | 'name'>;
