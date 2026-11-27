import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { downloadFile } from '@lobechat/utils/client';

import { isPdfFile } from '@/features/FileViewer/fileType';

import { FileService } from './index';

const { mockGetDocumentById, mockGetFileItemById } = vi.hoisted(() => ({
  mockGetDocumentById: vi.fn(),
  mockGetFileItemById: vi.fn(),
}));

vi.mock('@/libs/trpc/client', () => ({
  lambdaClient: {
    document: {
      getDocumentById: { query: mockGetDocumentById },
    },
    file: {
      getFileItemById: { query: mockGetFileItemById },
    },
  },
}));

describe('browser file reads', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('resolves an authenticated file through the API before fetching storage bytes', async () => {
    const service = new FileService();
    const storage = 'https://storage.example/signed';
    const resolve = vi.spyOn(service, 'getReadableUrl').mockResolvedValue(storage);
    const fetch = vi.fn().mockResolvedValue(new Response('preview'));
    vi.stubGlobal('fetch', fetch);

    const signal = new AbortController().signal;
    const response = await service.fetchReadableFile('/f/file_private', signal);
    expect(await response.text()).toBe('preview');
    expect(resolve).toHaveBeenCalledWith('file_private');
    expect(fetch).toHaveBeenCalledWith(storage, { cache: 'no-store', credentials: 'omit', signal });
  });

  it('does not resolve a different origin through the file API', async () => {
    const service = new FileService();
    const resolve = vi.spyOn(service, 'getReadableUrl');
    const external = 'https://external.example/f/file_private';
    await expect(service.resolveReadableFileUrl(external)).resolves.toBe(external);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('downloads through browser navigation for the same-origin proxy', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      expect((this as HTMLAnchorElement).href).toContain('/f/file_private?download=1');
    });
    await downloadFile('/f/file_private', 'private.txt');
    expect(click).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('FileService.getKnowledgeItem', () => {
  const service = new FileService();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses the backing file metadata when resolving a file-backed PDF document', async () => {
    mockGetDocumentById.mockResolvedValue({
      createdAt: new Date('2026-07-22T00:00:00.000Z'),
      fileId: 'file_pdf',
      fileType: 'custom/document',
      filename: 'PDF title without extension',
      id: 'docs_pdf',
      source: 'https://app.lobehub.com/f/file_pdf',
      sourceType: 'file',
      title: 'PDF title without extension',
      totalCharCount: 12_345,
      updatedAt: new Date('2026-07-22T00:00:00.000Z'),
    });
    mockGetFileItemById.mockResolvedValue({
      createdAt: new Date('2026-07-22T00:00:00.000Z'),
      fileType: 'application/pdf',
      id: 'file_pdf',
      name: 'original.pdf',
      size: 98_765,
      sourceType: 'file',
      updatedAt: new Date('2026-07-22T00:00:00.000Z'),
      url: 'https://app.lobehub.com/f/file_pdf',
    });

    const result = await service.getKnowledgeItem('docs_pdf');

    expect(result).toMatchObject({
      fileId: 'file_pdf',
      fileType: 'application/pdf',
      id: 'docs_pdf',
      name: 'original.pdf',
      size: 98_765,
      sourceType: 'document',
      url: 'https://app.lobehub.com/f/file_pdf',
    });
    expect(
      isPdfFile({ fileName: result?.name, fileType: result?.fileType, path: result?.url }),
    ).toBe(true);
  });

  it('keeps native documents as pages without requesting backing file metadata', async () => {
    mockGetDocumentById.mockResolvedValue({
      createdAt: new Date('2026-07-22T00:00:00.000Z'),
      fileId: null,
      fileType: 'custom/document',
      filename: 'Native page',
      id: 'docs_page',
      source: 'page',
      sourceType: 'api',
      title: 'Native page',
      totalCharCount: 100,
      updatedAt: new Date('2026-07-22T00:00:00.000Z'),
    });

    const result = await service.getKnowledgeItem('docs_page');

    expect(mockGetFileItemById).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      fileId: null,
      fileType: 'custom/document',
      id: 'docs_page',
      name: 'Native page',
      sourceType: 'document',
    });
    expect(
      isPdfFile({ fileName: result?.name, fileType: result?.fileType, path: result?.url }),
    ).toBe(false);
  });
});
