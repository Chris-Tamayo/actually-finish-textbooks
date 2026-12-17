import { CfnOutput, Duration, Fn, RemovalPolicy, SecretValue, Stack, type StackProps } from 'aws-cdk-lib'
import { CfnStage, CorsHttpMethod, HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2'
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers'
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import * as cognito from 'aws-cdk-lib/aws-cognito'
import { AttributeType, Billing, TableV2 } from 'aws-cdk-lib/aws-dynamodb'
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda'
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs'
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs'
import type { Construct } from 'constructs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

export interface AftStackProps extends StackProps {
  /** The deployed site, e.g. https://chris-tamayo.github.io/actually-finish-textbooks/ */
  siteUrl: string
  /** The Vite dev server URL. */
  localUrl: string
  /** Managed login domain prefix. Must be unique in the region. Default: aft-<account id>. */
  cognitoDomainPrefix?: string
  /** A verified SES identity to send Cognito emails from. Unset: Cognito's default sender. */
  sesFromEmail?: string
  /** Turn on once the secret `aft/google` exists (see README). */
  googleSignIn?: boolean
  /** Turn on once the secret `aft/apple` exists (see README). */
  appleSignIn?: boolean
}

/** Secrets Manager names for the identity provider credentials. Never committed. */
export const GOOGLE_SECRET = 'aft/google'
export const APPLE_SECRET = 'aft/apple'

const origin = (url: string) => new URL(url).origin

export class AftStack extends Stack {
  constructor(scope: Construct, id: string, props: AftStackProps) {
    super(scope, id, props)

    // ---------- Cognito ----------

    const userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: 'actually-finish-textbooks',
      // Managed login (the newer sign-in pages) needs the Essentials plan.
      featurePlan: cognito.FeaturePlan.ESSENTIALS,
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      signInCaseSensitive: false,
      autoVerify: { email: true },
      keepOriginal: { email: true },
      standardAttributes: { email: { required: true, mutable: true } },
      passwordPolicy: {
        minLength: 10,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
        tempPasswordValidity: Duration.days(3),
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      userVerification: {
        emailSubject: 'Verify your email for Actually Finish Textbooks',
        emailBody: 'Your verification code is {####}',
        emailStyle: cognito.VerificationEmailStyle.CODE,
      },
      email: props.sesFromEmail
        ? cognito.UserPoolEmail.withSES({
            fromEmail: props.sesFromEmail,
            fromName: 'Actually Finish Textbooks',
            sesRegion: this.region,
          })
        : cognito.UserPoolEmail.withCognito(),
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
    })

    const providers: cognito.UserPoolClientIdentityProvider[] = [cognito.UserPoolClientIdentityProvider.COGNITO]
    const idps: cognito.IUserPoolIdentityProvider[] = []

    if (props.googleSignIn) {
      const google = new cognito.UserPoolIdentityProviderGoogle(this, 'Google', {
        userPool,
        clientId: SecretValue.secretsManager(GOOGLE_SECRET, { jsonField: 'clientId' }).unsafeUnwrap(),
        clientSecretValue: SecretValue.secretsManager(GOOGLE_SECRET, { jsonField: 'clientSecret' }),
        scopes: ['openid', 'email', 'profile'],
        attributeMapping: {
          email: cognito.ProviderAttribute.GOOGLE_EMAIL,
          emailVerified: cognito.ProviderAttribute.GOOGLE_EMAIL_VERIFIED,
          givenName: cognito.ProviderAttribute.GOOGLE_GIVEN_NAME,
          familyName: cognito.ProviderAttribute.GOOGLE_FAMILY_NAME,
        },
      })
      providers.push(cognito.UserPoolClientIdentityProvider.GOOGLE)
      idps.push(google)
    }

    if (props.appleSignIn) {
      const apple = new cognito.UserPoolIdentityProviderApple(this, 'Apple', {
        userPool,
        clientId: SecretValue.secretsManager(APPLE_SECRET, { jsonField: 'servicesId' }).unsafeUnwrap(),
        teamId: SecretValue.secretsManager(APPLE_SECRET, { jsonField: 'teamId' }).unsafeUnwrap(),
        keyId: SecretValue.secretsManager(APPLE_SECRET, { jsonField: 'keyId' }).unsafeUnwrap(),
        privateKeyValue: SecretValue.secretsManager(APPLE_SECRET, { jsonField: 'privateKey' }),
        scopes: ['name', 'email'],
        attributeMapping: {
          email: cognito.ProviderAttribute.APPLE_EMAIL,
          emailVerified: cognito.ProviderAttribute.APPLE_EMAIL_VERIFIED,
          givenName: cognito.ProviderAttribute.APPLE_FIRST_NAME,
          familyName: cognito.ProviderAttribute.APPLE_LAST_NAME,
        },
      })
      providers.push(cognito.UserPoolClientIdentityProvider.APPLE)
      idps.push(apple)
    }

    // The app's redirect URI is origin + pathname (src/auth.ts), so these must match exactly.
    const appUrls = [props.localUrl, props.siteUrl]

    // Public client for a browser SPA: no secret, authorization code + PKCE only.
    const client = userPool.addClient('WebClient', {
      userPoolClientName: 'web',
      generateSecret: false,
      authFlows: {},
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: appUrls,
        logoutUrls: appUrls,
      },
      supportedIdentityProviders: providers,
      preventUserExistenceErrors: true,
      idTokenValidity: Duration.hours(1),
      accessTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(30),
      enableTokenRevocation: true,
    })
    for (const idp of idps) client.node.addDependency(idp)

    const domain = userPool.addDomain('Domain', {
      cognitoDomain: { domainPrefix: props.cognitoDomainPrefix ?? Fn.join('-', ['aft', this.account]) },
      managedLoginVersion: cognito.ManagedLoginVersion.NEWER_MANAGED_LOGIN,
    })

    // Managed login (v2) shows an error page for a client with no branding, so use the default style.
    new cognito.CfnManagedLoginBranding(this, 'LoginBranding', {
      userPoolId: userPool.userPoolId,
      clientId: client.userPoolClientId,
      useCognitoProvidedValues: true,
    }).node.addDependency(domain)

    // ---------- DynamoDB (layout from src/shared/sync-contract.ts) ----------

    const table = new TableV2(this, 'SyncTable', {
      partitionKey: { name: 'PK', type: AttributeType.STRING },
      sortKey: { name: 'SK', type: AttributeType.STRING },
      billing: Billing.onDemand(),
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
      globalSecondaryIndexes: [
        {
          indexName: 'bySyncedAt',
          partitionKey: { name: 'PK', type: AttributeType.STRING },
          sortKey: { name: 'syncedAt', type: AttributeType.NUMBER },
        },
      ],
    })

    // ---------- Lambda + HTTP API ----------

    const fn = new NodejsFunction(this, 'SyncFunction', {
      entry: join(here, '../lambda/sync.ts'),
      handler: 'handler',
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(10),
      environment: { TABLE_NAME: table.tableName },
      depsLockFilePath: join(here, '../package-lock.json'),
      bundling: { format: OutputFormat.ESM, minify: true, sourceMap: true, target: 'node22' },
      logGroup: new LogGroup(this, 'SyncLogs', { retention: RetentionDays.ONE_MONTH, removalPolicy: RemovalPolicy.DESTROY }),
    })
    table.grantReadWriteData(fn)

    const api = new HttpApi(this, 'Api', {
      apiName: 'actually-finish-textbooks',
      corsPreflight: {
        allowOrigins: [origin(props.siteUrl), origin(props.localUrl)],
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.POST, CorsHttpMethod.OPTIONS],
        allowHeaders: ['authorization', 'content-type'],
        maxAge: Duration.days(1),
      },
    })
    // Keep a runaway client from running up a bill.
    const stage = api.defaultStage!.node.defaultChild as CfnStage
    stage.defaultRouteSettings = { throttlingRateLimit: 20, throttlingBurstLimit: 40 }

    // Validates the ID token: issuer is this user pool, audience is the web client.
    const authorizer = new HttpUserPoolAuthorizer('Cognito', userPool, { userPoolClients: [client] })
    api.addRoutes({
      path: '/sync',
      methods: [HttpMethod.GET, HttpMethod.POST],
      integration: new HttpLambdaIntegration('SyncIntegration', fn),
      authorizer,
    })

    // ---------- Outputs: copy into .env.local and the GitHub repo variables ----------

    new CfnOutput(this, 'ViteCognitoDomain', { value: domain.baseUrl(), description: 'VITE_COGNITO_DOMAIN' })
    new CfnOutput(this, 'ViteCognitoClientId', { value: client.userPoolClientId, description: 'VITE_COGNITO_CLIENT_ID' })
    new CfnOutput(this, 'ViteApiUrl', { value: api.apiEndpoint, description: 'VITE_API_URL' })
  }
}
