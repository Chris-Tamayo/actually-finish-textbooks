/** Writes ../.env.local from the outputs file that `npm run deploy` saves. */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const outputs = JSON.parse(readFileSync(join(here, '../cdk-outputs.json'), 'utf8')).ActuallyFinishTextbooks
const env = [
  `VITE_COGNITO_DOMAIN=${outputs.ViteCognitoDomain}`,
  `VITE_COGNITO_CLIENT_ID=${outputs.ViteCognitoClientId}`,
  `VITE_API_URL=${outputs.ViteApiUrl}`,
].join('\n')
const target = join(here, '../../.env.local')
writeFileSync(target, env + '\n')
console.log(`Wrote ${target}:\n${env}`)
