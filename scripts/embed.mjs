import {readFile, writeFile} from 'node:fs/promises'

// The browser and the BB sandbox use the same offline documents.
const html = await readFile(new URL('../iterator.html', import.meta.url), 'utf8')
const http = await readFile(new URL('../http.html', import.meta.url), 'utf8')
const output = new URL('../lesson.json', import.meta.url)
const bundle = JSON.stringify({html,http}) + '\n'
if (process.argv.includes('--check')) {
  if (await readFile(output, 'utf8') !== bundle) {
    throw new Error('lesson.json is stale. Run npm run embed and include the result.')
  }
} else {
  await writeFile(output, bundle)
}
