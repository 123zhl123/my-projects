import { realpath, stat } from 'node:fs/promises'
import { resolve, isAbsolute, basename } from 'node:path'
import { isBotGroupDocumentPath } from '../../shared/bots/bot-group-turn-documents'

export async function existingGroupDocuments(
  paths: readonly string[],
  folderPath?: string
): Promise<{ name: string; path: string }[]> {
  const documents: { name: string; path: string }[] = []
  for (const candidate of paths) {
    if (!isBotGroupDocumentPath(candidate) || (!isAbsolute(candidate) && !folderPath)) {
      continue
    }
    const path = resolve(folderPath ?? '', candidate)
    try {
      const canonical = await realpath(path)
      if (
        isBotGroupDocumentPath(canonical) &&
        (await stat(canonical)).isFile() &&
        !documents.some((document) => document.path === canonical)
      ) {
        documents.push({ name: basename(path), path: canonical })
      }
    } catch {
      /* Deleted or inaccessible files offer no working link. */
    }
  }
  return documents
}

export async function requireWrittenGroupDocument(path: string, since: number): Promise<string> {
  if (!isBotGroupDocumentPath(path) || !isAbsolute(path)) {
    throw new Error('文档必须使用无路径穿越的绝对文件路径。')
  }
  const canonical = await realpath(path)
  const file = await stat(canonical)
  if (!file.isFile() || !isBotGroupDocumentPath(canonical) || file.mtimeMs < since) {
    throw new Error('文档未在本轮创建或修改，或路径不是文档文件。')
  }
  return canonical
}
