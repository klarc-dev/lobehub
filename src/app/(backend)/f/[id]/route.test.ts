// @vitest-environment node
import { TRPCError } from '@trpc/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GET } from './route';

const mocks = vi.hoisted(() => ({
  candidate: vi.fn(),
  checkLibrary: vi.fn(),
  download: vi.fn(),
  getMember: vi.fn(),
  preview: vi.fn(),
  scoped: vi.fn(),
  user: '' as string | undefined,
}));

vi.mock('../../middleware/auth', () => ({
  checkAuth: (handler: (request: Request, ctx: object) => Promise<Response>) => (req: Request) =>
    mocks.user
      ? handler(req, { serverDB: {}, userId: mocks.user })
      : new Response(null, { status: 401 }),
}));
vi.mock('@/database/models/file', () => ({
  FileModel: class {
    static getFileById = mocks.candidate;
    findById = (...args: unknown[]) => mocks.scoped(this.userId, this.workspaceId, ...args);
    constructor(
      _: unknown,
      private userId: string,
      private workspaceId?: string,
    ) {}
  },
}));
vi.mock('@/database/models/workspaceMember', () => ({
  WorkspaceMemberModel: class {
    getMember = mocks.getMember;
  },
}));
vi.mock('@/server/services/file', () => ({
  FileService: class {
    createCachedPreSignedUrlForPreview = mocks.preview;
    createDownloadUrl = mocks.download;
  },
}));
vi.mock('@/server/services/knowledgeBaseAccess', () => ({
  assertFileNotInRestrictedKnowledgeBase: mocks.checkLibrary,
}));

const file = { id: 'file-id', name: 'image.png', url: 'files/image.png', userId: 'owner' };
const get = (suffix = '') =>
  GET(new Request(`https://lobehub.com/f/file-id${suffix}`), {
    params: Promise.resolve({ id: file.id }),
  });

describe('private file proxy', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user = 'owner';
    mocks.candidate.mockResolvedValue(file);
    mocks.scoped.mockImplementation((user) => (user === 'owner' ? file : undefined));
    mocks.preview.mockResolvedValue('https://s3.example.com/preview');
    mocks.download.mockResolvedValue('https://s3.example.com/download');
  });

  it('does not look up anonymous requests', async () => {
    mocks.user = undefined;
    expect((await get()).status).toBe(401);
    expect(mocks.candidate).not.toHaveBeenCalled();
  });

  it('does not sign when the scoped read denies access', async () => {
    mocks.user = 'unrelated';
    expect((await get()).status).toBe(404);
    expect(mocks.preview).not.toHaveBeenCalled();
  });

  it('does not read a workspace file for a revoked member, even the original owner', async () => {
    mocks.candidate.mockResolvedValue({ ...file, workspaceId: 'workspace' });
    expect((await get()).status).toBe(404);
    expect(mocks.getMember).toHaveBeenCalledWith('workspace', 'owner');
    expect(mocks.scoped).not.toHaveBeenCalled();
  });

  it('signs an authorized workspace preview without caching the redirect', async () => {
    mocks.candidate.mockResolvedValue({ ...file, workspaceId: 'workspace' });
    mocks.user = 'member';
    mocks.getMember.mockResolvedValue({ role: 'member' });
    mocks.scoped.mockResolvedValue(file);
    const response = await get();
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://s3.example.com/preview');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(mocks.scoped).toHaveBeenCalledWith('member', 'workspace', file.id);
    expect(mocks.preview).toHaveBeenCalledWith(file.url, 300);
  });

  it('signs the owner download with content disposition', async () => {
    const response = await get('?download=1');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://s3.example.com/download');
    expect(mocks.download).toHaveBeenCalledWith(file.url, file.name, 300);
    expect(mocks.preview).not.toHaveBeenCalled();
  });

  it('does not sign a file in a restricted library', async () => {
    mocks.checkLibrary.mockRejectedValue(new TRPCError({ code: 'FORBIDDEN' }));
    expect((await get()).status).toBe(404);
    expect(mocks.preview).not.toHaveBeenCalled();
  });
});
