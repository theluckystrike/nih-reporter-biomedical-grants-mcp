export interface FetchOpts {
  cacheTtl?: number;
  timeoutMs?: number;
  accept?: string;
  method?: 'GET' | 'POST';
  body?: string;
  contentType?: string;
}

export type FetchText = (url: string, opts?: FetchOpts) => Promise<string>;
