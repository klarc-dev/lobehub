import { TRPCError } from '@trpc/server';

import { FileModel } from '@/database/models/file';
import { WorkspaceMemberModel } from '@/database/models/workspaceMember';
import { LOBE_CHAT_OIDC_AUTH_HEADER } from '@/envs/auth';
import { FileService } from '@/server/services/file';
import { assertFileNotInRestrictedKnowledgeBase } from '@/server/services/knowledgeBaseAccess';

import { checkAuth } from '../../middleware/auth';

type Params = Promise<{ id: string }>;

const authenticatedRead = (params: Params) =>
  checkAuth(async (req, { serverDB, userId }) => {
    const { id } = await params;
    const candidate = await FileModel.getFileById(serverDB, id);
    const notFound = () => new Response('File not found', { status: 404 });
    if (!candidate) return notFound();

    const workspaceId = candidate.workspaceId ?? undefined;
    if (
      workspaceId &&
      !(await new WorkspaceMemberModel(serverDB, userId).getMember(workspaceId, userId))
    ) {
      return notFound();
    }
    const file = await new FileModel(serverDB, userId, workspaceId).findById(id);
    if (!file) return notFound();
    try {
      await assertFileNotInRestrictedKnowledgeBase({ serverDB, userId, workspaceId }, id);
    } catch (error) {
      if (error instanceof TRPCError && error.code === 'FORBIDDEN') return notFound();
      throw error;
    }

    const service = new FileService(serverDB, userId, workspaceId);
    const isDownload = new URL(req.url).searchParams.get('download') === '1';
    const url = isDownload
      ? await service.createDownloadUrl(file.url, file.name, 300)
      : await service.createCachedPreSignedUrlForPreview(file.url, 300);
    return new Response(null, { headers: { Location: url }, status: 302 });
  });

export const GET = async (req: Request, { params }: { params: Params }) => {
  const headers = {
    'Cache-Control': 'private, no-store',
    'Vary': `Cookie, ${LOBE_CHAT_OIDC_AUTH_HEADER}`,
  };
  try {
    const response = await authenticatedRead(params)(req, { params: Promise.resolve({}) });
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    return response;
  } catch (error) {
    console.error('File proxy error:', error);
    return new Response('Internal server error', { headers, status: 500 });
  }
};
