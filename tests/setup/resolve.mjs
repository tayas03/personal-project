// 시험(node:test)에서 '@/utils/...'처럼 Next.js가 쓰는 줄임 경로와 확장자 없는 경로를 찾게 해 준다
import { statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const isFile = (p) => {
  try {
    return statSync(p).isFile()
  } catch {
    return false
  }
}
const withExtension = (base) => [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(isFile)

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const found = withExtension(path.join(root, 'src', specifier.slice(2)))
    if (found) return nextResolve(pathToFileURL(found).href, context)
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier) && context.parentURL) {
    const found = withExtension(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier))
    if (found) return nextResolve(pathToFileURL(found).href, context)
  }
  return nextResolve(specifier, context)
}
