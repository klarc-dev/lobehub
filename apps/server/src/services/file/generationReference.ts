import { TRPCError } from '@trpc/server';

import { appEnv } from '@/envs/app';

import type { FileService } from './index';

export const isLocalGenerationReference = (value: string) =>
  value.startsWith(`${appEnv.APP_URL.replace(/\/$/, '')}/f/`);

export const resolveGenerationReference = async (
  service: Pick<FileService, 'createCachedPreSignedUrlForPreview' | 'getKeyFromFullUrl'>,
  value: string,
) => {
  if (!isLocalGenerationReference(value)) return value;
  const key = await service.getKeyFromFullUrl(value);
  if (!key) throw new TRPCError({ code: 'NOT_FOUND', message: 'Reference image not found' });
  return service.createCachedPreSignedUrlForPreview(key);
};
