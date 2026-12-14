import { readFileSync } from 'node:fs'

const expected = JSON.parse(readFileSync(new URL('./.firebaserc', import.meta.url), 'utf8')).projects.default
if (!expected || process.env.GCLOUD_PROJECT !== expected) {
  console.error('Deployment blocked. Use the project named in the demo service .firebaserc.')
  process.exit(1)
}
