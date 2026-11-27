import { describe, expect, it, vi } from 'vitest';

import { resolveGenerationReference } from './generationReference';

vi.mock('@/envs/app', () => ({ appEnv: { APP_URL: 'https://lobe.example/' } }));

const service = () => ({
  createCachedPreSignedUrlForPreview: vi.fn().mockResolvedValue('https://storage.example/signed'),
  getKeyFromFullUrl: vi.fn(),
});

describe('generation reference URLs', () => {
  it('signs a scoped local file for an external provider', async () => {
    const files = service();
    files.getKeyFromFullUrl.mockResolvedValue('files/owner/image.png');
    const url = 'https://lobe.example/f/file_owner';
    expect(await resolveGenerationReference(files, url)).toBe('https://storage.example/signed');
    expect(files.getKeyFromFullUrl).toHaveBeenCalledWith(url);
    expect(files.createCachedPreSignedUrlForPreview).toHaveBeenCalledWith('files/owner/image.png');
  });

  it('does not sign an unreadable local file', async () => {
    const files = service();
    files.getKeyFromFullUrl.mockResolvedValue(null);
    await expect(
      resolveGenerationReference(files, 'https://lobe.example/f/file_other'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(files.createCachedPreSignedUrlForPreview).not.toHaveBeenCalled();
  });

  it('does not interpret foreign URLs as local references', async () => {
    const files = service();
    const url = 'https://lobe.example.other/f/file_owner';
    expect(await resolveGenerationReference(files, url)).toBe(url);
    expect(files.getKeyFromFullUrl).not.toHaveBeenCalled();
  });
});
