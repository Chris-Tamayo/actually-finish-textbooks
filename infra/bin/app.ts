import { App } from 'aws-cdk-lib'
import { AftStack } from '../lib/stack.ts'

const app = new App()
const ctx = (key: string) => app.node.tryGetContext(key) as string | boolean | undefined
const flag = (key: string) => ctx(key) === true || ctx(key) === 'true'

// Pin the AWS account so a deploy from a shell signed in to any other account fails
// instead of creating a second copy of the stack there.
const account = (ctx('account') as string | undefined) ?? process.env.CDK_DEFAULT_ACCOUNT

new AftStack(app, 'ActuallyFinishTextbooks', {
  env: { account, region: process.env.CDK_DEFAULT_REGION },
  description: 'Actually Finish Textbooks: sign-in (Cognito) and sync API (API Gateway, Lambda, DynamoDB)',
  siteUrl: ctx('siteUrl') as string,
  localUrl: ctx('localUrl') as string,
  cognitoDomainPrefix: ctx('cognitoDomainPrefix') as string | undefined,
  sesFromEmail: ctx('sesFromEmail') as string | undefined,
  googleSignIn: flag('googleSignIn'),
  appleSignIn: flag('appleSignIn'),
})
