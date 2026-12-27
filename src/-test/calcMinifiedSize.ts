import { fileURLToPath } from 'url'
import { build, type Plugin } from 'vite'

// Leaves the code of every import out of the size
const EXTERNAL_IMPORTS_PLUGIN: Plugin = {
  name: 'external-imports',
  enforce: 'pre',
  resolveId: (id, importer) =>
    importer == null ? null : { id, external: true },
}

// TODO: use calcMinifiedSize of @flemist/simple-utils/node, when a version of it that has this function is published
/**
 * Calculates how many bytes the files take in a production bundle, without the code that they import
 * @param urls files as file URLs, such as `new URL('./file.ts', import.meta.url)`
 */
export async function calcMinifiedSize(urls: URL[]): Promise<number> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [EXTERNAL_IMPORTS_PLUGIN],
    build: {
      write: false,
      rollupOptions: {
        input: urls.map(o => fileURLToPath(o)),
        preserveEntrySignatures: 'strict',
        // Every import gets the same path, because the real paths, absolute ones among them, would make the size depend
        // on the folder of the project
        output: { paths: () => '_' },
      },
    },
  })
  if (!('output' in result)) {
    throw new Error('[test][calcMinifiedSize] the build gave no single output')
  }
  let size = 0
  for (let i = 0; i < result.output.length; i++) {
    const item = result.output[i]
    if (item.type === 'chunk') {
      size += Buffer.byteLength(item.code)
    }
  }
  return size
}
